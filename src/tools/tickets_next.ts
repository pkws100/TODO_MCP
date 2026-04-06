/**
 * Registers the tickets_next tool for the next sensible task per assignee or for one selected assignee.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AssigneeCatalogEntry, AssigneeResolution } from "../assignee_resolver.js";
import { assertSuccessfulResponse, createErrorResult, createSuccessResult } from "../response_parser.js";
import type { ToolResponsePayload } from "../types.js";
import {
  buildQuery,
  ticketsNextInputSchema,
  ticketsNextInputShape,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

const DEFAULT_AFTER_DAYS = 3;
const OPEN_STATUSES = new Set(["neu", "in_bearbeitung", "wartet"]);
const UNASSIGNED_KEY = "unassigned";

type SelectionType = "deadline" | "no_deadline_fallback";
type ScopeType = "all_responsibles" | "single_assignee";

interface NextTicketCandidate extends Record<string, unknown> {
  readonly selection_type: SelectionType;
  readonly selection_type_label: string;
  readonly assignee_key: string;
  readonly assignee_label: string;
  readonly assignee_id: number | null;
  readonly today_window_end: string;
  readonly next_deadline_date: string | null;
}

interface NextAssigneeGroup {
  readonly assignee_key: string;
  readonly assignee_label: string;
  readonly assignee_id: number | null;
  readonly selection_type: SelectionType;
  readonly selection_type_label: string;
  readonly item: NextTicketCandidate;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asRecordArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry) => asRecord(entry))
    .filter((entry): entry is Record<string, unknown> => entry !== null);
}

function stringValue(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  if (typeof value === "number") {
    return String(value);
  }

  return null;
}

function numberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function normalizeLookup(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function normalizeStatus(value: unknown): string | null {
  const text = stringValue(value);
  if (text === null) {
    return null;
  }

  const normalized = normalizeLookup(text);
  switch (normalized) {
    case "new":
      return "neu";
    case "in bearbeitung":
    case "in progress":
      return "in_bearbeitung";
    case "waiting":
      return "wartet";
    case "done":
    case "completed":
      return "erledigt";
    case "cancelled":
    case "canceled":
      return "abgebrochen";
    default:
      return normalized.replace(/\s+/g, "_");
  }
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dateFromIsoDate(value: string): Date | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return null;
  }

  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(parsed.getTime()) ? null : startOfLocalDay(parsed);
}

function parseDeadlineDate(record: Record<string, unknown>): Date | null {
  const candidates = [
    stringValue(record.deadline),
    stringValue(record.deadline_date),
    stringValue(record.deadline_iso),
  ].filter((value): value is string => value !== null);

  for (const candidate of candidates) {
    const dateOnly = candidate.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? candidate;
    const isoParsed = dateFromIsoDate(dateOnly);
    if (isoParsed) {
      return isoParsed;
    }

    const parsedTimestamp = Date.parse(candidate);
    if (!Number.isNaN(parsedTimestamp)) {
      return startOfLocalDay(new Date(parsedTimestamp));
    }
  }

  return null;
}

function isoDate(value: Date): string {
  const year = value.getFullYear();
  const month = `${value.getMonth() + 1}`.padStart(2, "0");
  const day = `${value.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(value: Date, days: number): Date {
  const copy = new Date(value);
  copy.setDate(copy.getDate() + days);
  return startOfLocalDay(copy);
}

function summarizeTicket(record: Record<string, unknown>): string {
  const nr = stringValue(record.nr);
  const id = stringValue(record.id);
  const externalRef = stringValue(record.external_ref);
  const title = stringValue(record.beschreibung1) ?? stringValue(record.title) ?? "Ohne Titel";
  const status = stringValue(record.status_label) ?? stringValue(record.status);
  const assignee = stringValue(record.hauptverantwortlicher_label);
  const deadline = stringValue(record.deadline_label) ?? stringValue(record.deadline);

  const identifiers = [
    nr ? `#${nr}` : null,
    id ? `id ${id}` : null,
    externalRef ? `external_ref ${externalRef}` : null,
  ].filter((value): value is string => value !== null);

  const parts = [
    identifiers.length > 0 ? identifiers.join(", ") : "ohne Kennung",
    title,
    status ? `Status ${status}` : null,
    assignee ? `Verantwortlich ${assignee}` : null,
    deadline ? `Faellig ${deadline}` : "Ohne Deadline",
  ].filter((value): value is string => value !== null);

  return parts.join(" | ");
}

function selectionLabel(selectionType: SelectionType): string {
  return selectionType === "deadline" ? "Naechste Deadline" : "Fallback ohne Deadline";
}

function candidateSortKey(candidate: NextTicketCandidate): string {
  if (candidate.selection_type === "deadline" && candidate.next_deadline_date) {
    return `0-${candidate.next_deadline_date}`;
  }

  return `1-${String(candidate.nr ?? candidate.id ?? candidate.external_ref ?? "")}`;
}

function chooseGroupCandidate(
  items: readonly Record<string, unknown>[],
  afterDate: Date,
  assigneeKey: string,
  assigneeLabel: string,
  assigneeId: number | null,
): NextAssigneeGroup | null {
  const withDeadlineAfterWindow = items
    .map((item) => ({ item, deadlineDate: parseDeadlineDate(item) }))
    .filter((entry): entry is { item: Record<string, unknown>; deadlineDate: Date } =>
      entry.deadlineDate !== null && entry.deadlineDate.getTime() > afterDate.getTime())
    .sort((left, right) => left.deadlineDate.getTime() - right.deadlineDate.getTime());

  if (withDeadlineAfterWindow.length > 0) {
    const selected = withDeadlineAfterWindow[0];
    const candidate: NextTicketCandidate = {
      ...selected.item,
      selection_type: "deadline",
      selection_type_label: selectionLabel("deadline"),
      assignee_key: assigneeKey,
      assignee_label: assigneeLabel,
      assignee_id: assigneeId,
      today_window_end: isoDate(afterDate),
      next_deadline_date: isoDate(selected.deadlineDate),
    };

    return {
      assignee_key: assigneeKey,
      assignee_label: assigneeLabel,
      assignee_id: assigneeId,
      selection_type: "deadline",
      selection_type_label: selectionLabel("deadline"),
      item: candidate,
    };
  }

  const withoutDeadline = items
    .filter((item) => parseDeadlineDate(item) === null)
    .sort((left, right) => {
      const leftNr = numberValue(left.nr) ?? Number.MAX_SAFE_INTEGER;
      const rightNr = numberValue(right.nr) ?? Number.MAX_SAFE_INTEGER;
      if (leftNr !== rightNr) {
        return leftNr - rightNr;
      }

      return String(left.id ?? left.external_ref ?? "").localeCompare(String(right.id ?? right.external_ref ?? ""));
    });

  if (withoutDeadline.length > 0) {
    const selected = withoutDeadline[0];
    const candidate: NextTicketCandidate = {
      ...selected,
      selection_type: "no_deadline_fallback",
      selection_type_label: selectionLabel("no_deadline_fallback"),
      assignee_key: assigneeKey,
      assignee_label: assigneeLabel,
      assignee_id: assigneeId,
      today_window_end: isoDate(afterDate),
      next_deadline_date: null,
    };

    return {
      assignee_key: assigneeKey,
      assignee_label: assigneeLabel,
      assignee_id: assigneeId,
      selection_type: "no_deadline_fallback",
      selection_type_label: selectionLabel("no_deadline_fallback"),
      item: candidate,
    };
  }

  return null;
}

function buildNextSummary(
  groups: readonly NextAssigneeGroup[],
  params: {
    readonly afterDays: number;
    readonly scope: ScopeType;
    readonly assigneeLabel: string | null;
  },
): string {
  if (groups.length === 0) {
    return params.scope === "single_assignee" && params.assigneeLabel
      ? `tickets_next fuer ${params.assigneeLabel}: Keine offene naechste Aufgabe gefunden.`
      : "tickets_next: Keine offenen naechsten Tickets gefunden.";
  }

  if (params.scope === "single_assignee") {
    const selected = groups[0];
    return [
      `tickets_next fuer ${selected.assignee_label}: ${selected.selection_type_label}.`,
      summarizeTicket(selected.item),
    ].join(" ");
  }

  const preview = groups
    .map((group) => `${group.assignee_label}: ${group.selection_type_label} | ${summarizeTicket(group.item)}`)
    .join("; ");

  return [
    `tickets_next: ${groups.length} naechste Aufgaben nach ${params.afterDays} Tagen Suchfenster.`,
    `Verteilung: ${preview}.`,
  ].join(" ");
}

function buildPayloadData(
  groups: readonly NextAssigneeGroup[],
  params: {
    readonly scope: ScopeType;
    readonly afterDays: number;
    readonly requestedStart: number;
    readonly requestedLimit: number | null;
    readonly totalBeforePaging: number;
    readonly ownerId: number | null;
    readonly assigneeLabel: string | null;
    readonly assigneeResolution: AssigneeResolution | null;
  },
): Record<string, unknown> {
  return {
    scope: params.scope,
    count: groups.length,
    total_before_paging: params.totalBeforePaging,
    after_days: params.afterDays,
    owner_filter: params.ownerId,
    assignee_label: params.assigneeLabel,
    items: groups.map((group) => group.item),
    groups_by_assignee: groups,
    paging: {
      start: params.requestedStart,
      limit: params.requestedLimit,
    },
    assignee_resolution: params.assigneeResolution,
  };
}

function buildAssignableLookup(catalogItems: readonly AssigneeCatalogEntry[]): Map<number, AssigneeCatalogEntry> {
  const lookup = new Map<number, AssigneeCatalogEntry>();
  for (const item of catalogItems) {
    if (item.assignable && item.id !== null) {
      lookup.set(item.id, item);
    }
  }

  return lookup;
}

function groupOpenItems(
  items: readonly Record<string, unknown>[],
  assignableLookup: Map<number, AssigneeCatalogEntry>,
): Map<string, { assigneeId: number | null; assigneeLabel: string; items: Record<string, unknown>[] }> {
  const groups = new Map<string, { assigneeId: number | null; assigneeLabel: string; items: Record<string, unknown>[] }>();

  for (const item of items) {
    if (!OPEN_STATUSES.has(normalizeStatus(item.status_label ?? item.status) ?? "")) {
      continue;
    }

    const ownerId = numberValue(item.hauptverantwortlicher);
    if (ownerId !== null && assignableLookup.has(ownerId)) {
      const assignee = assignableLookup.get(ownerId) as AssigneeCatalogEntry;
      const key = `assignee:${ownerId}`;
      const existing = groups.get(key) ?? {
        assigneeId: ownerId,
        assigneeLabel: assignee.name,
        items: [],
      };
      existing.items.push(item);
      groups.set(key, existing);
      continue;
    }

    if (ownerId === null || ownerId <= 0) {
      const existing = groups.get(UNASSIGNED_KEY) ?? {
        assigneeId: null,
        assigneeLabel: "Ohne Zuweisung",
        items: [],
      };
      existing.items.push(item);
      groups.set(UNASSIGNED_KEY, existing);
    }
  }

  return groups;
}

export function registerTicketsNextTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_next",
    {
      title: "Tickets Next",
      description: "Suggest the next open ticket per assignee or for one selected assignee after the current today window.",
      inputSchema: ticketsNextInputShape,
    },
    async (input) =>
      withParsedInput("tickets_next", ticketsNextInputSchema, input, async (parsedInput) => {
        try {
          const afterDays = parsedInput.after_days ?? DEFAULT_AFTER_DAYS;
          const query = buildQuery(parsedInput, ["after_days", "assignee_hint", "owner_id", "limit", "start"]);
          const [response, catalog] = await Promise.all([
            context.client.get("/todos/list", query),
            context.assignees.list(null),
          ]);
          assertSuccessfulResponse(response, "tickets_next failed.");

          const root = asRecord(response.data);
          const items = asRecordArray(root?.items);
          const afterDate = addDays(startOfLocalDay(new Date()), afterDays);
          const requestedStart = parsedInput.start ?? 0;
          const requestedLimit = parsedInput.limit ?? 1;

          let ownerId = numberValue(parsedInput.owner_id) ?? null;
          let assigneeLabel: string | null = null;
          let assigneeResolution: AssigneeResolution | null = null;
          const assigneeHint = stringValue(parsedInput.assignee_hint);

          if (ownerId === null && assigneeHint !== null) {
            const resolution = await context.assignees.resolveBody({}, assigneeHint);
            ownerId = numberValue(resolution.body.hauptverantwortlicher);
            assigneeLabel = resolution.resolution?.name ?? null;
            assigneeResolution = resolution.resolution ?? null;
          }

          const assignableLookup = buildAssignableLookup(catalog.items);
          let groups: NextAssigneeGroup[] = [];
          let scope: ScopeType = ownerId !== null || assigneeHint !== null ? "single_assignee" : "all_responsibles";

          if (scope === "single_assignee" && ownerId !== null) {
            const filteredItems = items.filter((item) => numberValue(item.hauptverantwortlicher) === ownerId);
            const group = chooseGroupCandidate(
              filteredItems,
              afterDate,
              `assignee:${ownerId}`,
              assigneeLabel ?? assignableLookup.get(ownerId)?.name ?? `ID ${ownerId}`,
              ownerId,
            );
            groups = group ? [group] : [];
            assigneeLabel = group?.assignee_label ?? assigneeLabel;
          } else {
            const grouped = groupOpenItems(items, assignableLookup);
            groups = [...grouped.entries()]
              .map(([key, group]) =>
                chooseGroupCandidate(group.items, afterDate, key, group.assigneeLabel, group.assigneeId))
              .filter((group): group is NextAssigneeGroup => group !== null)
              .sort((left, right) => {
                const selectionRank = left.selection_type === right.selection_type
                  ? 0
                  : left.selection_type === "deadline"
                    ? -1
                    : 1;
                if (selectionRank !== 0) {
                  return selectionRank;
                }

                const dateRank = candidateSortKey(left.item).localeCompare(candidateSortKey(right.item));
                if (dateRank !== 0) {
                  return dateRank;
                }

                return left.assignee_label.localeCompare(right.assignee_label, "de");
              });
          }

          const totalBeforePaging = groups.length;
          const pagedGroups = groups.slice(requestedStart, requestedStart + requestedLimit);

          const payload: ToolResponsePayload = {
            ok: true,
            code: response.code,
            message: response.message,
            warnings: response.warnings.concat(catalog.warnings),
            errors: [],
            data: buildPayloadData(pagedGroups, {
              scope,
              afterDays,
              requestedStart,
              requestedLimit,
              totalBeforePaging,
              ownerId,
              assigneeLabel,
              assigneeResolution,
            }),
            meta: {
              ...(response.meta ?? {}),
              source_endpoint: "/todos/list",
              requested_query: query,
              next_logic: {
                open_statuses: [...OPEN_STATUSES],
                after_days: afterDays,
                per_assignee_default: true,
                fallback_without_deadline: true,
              },
            },
            assignee_resolution: assigneeResolution,
            request: {
              method: "GET",
              path: "/todos/list",
              identifier: ownerId !== null ? { id: ownerId } : null,
            },
          };

          return createSuccessResult(
            payload,
            "tickets_next completed.",
            buildNextSummary(pagedGroups, {
              afterDays,
              scope,
              assigneeLabel,
            }),
          );
        } catch (error) {
          return createErrorResult(error, "tickets_next failed.");
        }
      }),
  );
}
