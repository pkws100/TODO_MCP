/**
 * Registers the tickets_backlog tool for full open-ticket backlog views per assignee.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AssigneeResolution } from "../assignee_resolver.js";
import { assertSuccessfulResponse, createErrorResult, createSuccessResult } from "../response_parser.js";
import type { ToolResponsePayload } from "../types.js";
import {
  buildQuery,
  ticketsBacklogInputSchema,
  ticketsBacklogInputShape,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

const OPEN_STATUSES = new Set(["neu", "in_bearbeitung", "wartet"]);

type BacklogBucket = "with_deadline" | "without_deadline";

interface BacklogTicketRecord extends Record<string, unknown> {
  readonly backlog_bucket: BacklogBucket;
  readonly backlog_bucket_label: string;
  readonly backlog_sort_key: string;
  readonly deadline_sort_date: string | null;
  readonly is_overdue: boolean;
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

function backlogBucketLabel(bucket: BacklogBucket): string {
  return bucket === "with_deadline" ? "Mit Deadline" : "Ohne Deadline";
}

function fallbackIdentifierKey(record: Record<string, unknown>): string {
  const id = stringValue(record.id);
  const externalRef = stringValue(record.external_ref);
  const nr = stringValue(record.nr);

  return id ?? externalRef ?? nr ?? "";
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

function compareBacklogItems(left: BacklogTicketRecord, right: BacklogTicketRecord): number {
  if (left.backlog_bucket !== right.backlog_bucket) {
    return left.backlog_bucket === "with_deadline" ? -1 : 1;
  }

  if (left.backlog_bucket === "with_deadline" && right.backlog_bucket === "with_deadline") {
    const deadlineRank = (left.deadline_sort_date ?? "").localeCompare(right.deadline_sort_date ?? "");
    if (deadlineRank !== 0) {
      return deadlineRank;
    }
  }

  const leftNr = numberValue(left.nr) ?? Number.MAX_SAFE_INTEGER;
  const rightNr = numberValue(right.nr) ?? Number.MAX_SAFE_INTEGER;
  if (leftNr !== rightNr) {
    return leftNr - rightNr;
  }

  return fallbackIdentifierKey(left).localeCompare(fallbackIdentifierKey(right));
}

function buildBacklogSummary(
  items: readonly BacklogTicketRecord[],
  params: {
    readonly assigneeLabel: string;
  },
): string {
  const withDeadline = items.filter((item) => item.backlog_bucket === "with_deadline");
  const overdue = withDeadline.filter((item) => item.is_overdue);
  const withoutDeadline = items.filter((item) => item.backlog_bucket === "without_deadline");

  if (items.length === 0) {
    return `tickets_backlog fuer ${params.assigneeLabel}: Keine offenen Tickets gefunden.`;
  }

  const preview = items
    .slice(0, 5)
    .map((item) => `${item.backlog_bucket_label}: ${summarizeTicket(item)}`)
    .join("; ");

  return [
    `tickets_backlog fuer ${params.assigneeLabel}: ${items.length} offene Tickets.`,
    `Mit Deadline ${withDeadline.length}, ueberfaellig ${overdue.length}, ohne Deadline ${withoutDeadline.length}.`,
    `Top-Tickets: ${preview}.`,
  ].join(" ");
}

function buildPayloadData(
  items: readonly BacklogTicketRecord[],
  params: {
    readonly ownerId: number;
    readonly assigneeLabel: string;
    readonly requestedStart: number;
    readonly requestedLimit: number | null;
    readonly totalBeforePaging: number;
  },
): Record<string, unknown> {
  const withDeadline = items.filter((item) => item.backlog_bucket === "with_deadline");
  const overdue = withDeadline.filter((item) => item.is_overdue);
  const withoutDeadline = items.filter((item) => item.backlog_bucket === "without_deadline");

  return {
    count: items.length,
    total_before_paging: params.totalBeforePaging,
    owner_filter: params.ownerId,
    assignee_label: params.assigneeLabel,
    items,
    counts: {
      with_deadline: withDeadline.length,
      overdue: overdue.length,
      without_deadline: withoutDeadline.length,
    },
    groups: {
      with_deadline: withDeadline,
      without_deadline: withoutDeadline,
    },
    paging: {
      start: params.requestedStart,
      limit: params.requestedLimit,
    },
  };
}

export function registerTicketsBacklogTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_backlog",
    {
      title: "Tickets Backlog",
      description: "List all open tickets for one selected assignee, team or department.",
      inputSchema: ticketsBacklogInputShape,
    },
    async (input) =>
      withParsedInput("tickets_backlog", ticketsBacklogInputSchema, input, async (parsedInput) => {
        try {
          const query = buildQuery(parsedInput, ["assignee_hint", "owner_id", "limit", "start"]);
          const response = await context.client.get("/todos/list", query);
          assertSuccessfulResponse(response, "tickets_backlog failed.");

          const root = asRecord(response.data);
          const items = asRecordArray(root?.items);
          const requestedStart = parsedInput.start ?? 0;
          const requestedLimit = parsedInput.limit ?? null;
          const today = startOfLocalDay(new Date());

          let ownerId = numberValue(parsedInput.owner_id);
          let assigneeLabel = ownerId !== null ? `ID ${ownerId}` : "Unbekannter Bearbeiter";
          let assigneeResolution: AssigneeResolution | null = null;
          const assigneeHint = stringValue(parsedInput.assignee_hint);

          if (ownerId === null && assigneeHint !== null) {
            const resolution = await context.assignees.resolveBody({}, assigneeHint);
            ownerId = numberValue(resolution.body.hauptverantwortlicher);
            assigneeLabel = resolution.resolution?.name ?? assigneeLabel;
            assigneeResolution = resolution.resolution ?? null;
          }

          const filtered = items
            .filter((item) => OPEN_STATUSES.has(normalizeStatus(item.status_label ?? item.status) ?? ""))
            .filter((item) => numberValue(item.hauptverantwortlicher) === ownerId)
            .map((item) => {
              const deadlineDate = parseDeadlineDate(item);
              const deadlineSortDate = deadlineDate ? isoDate(deadlineDate) : null;
              const bucket: BacklogBucket = deadlineDate ? "with_deadline" : "without_deadline";
              const itemAssigneeLabel = stringValue(item.hauptverantwortlicher_label);

              if (itemAssigneeLabel !== null) {
                assigneeLabel = itemAssigneeLabel;
              }

              return {
                ...item,
                backlog_bucket: bucket,
                backlog_bucket_label: backlogBucketLabel(bucket),
                backlog_sort_key: deadlineSortDate ?? fallbackIdentifierKey(item),
                deadline_sort_date: deadlineSortDate,
                is_overdue: deadlineDate !== null && deadlineDate.getTime() < today.getTime(),
              } satisfies BacklogTicketRecord;
            })
            .sort(compareBacklogItems);

          const pagedItems = requestedLimit === null
            ? filtered.slice(requestedStart)
            : filtered.slice(requestedStart, requestedStart + requestedLimit);

          const payload: ToolResponsePayload = {
            ok: true,
            code: response.code,
            message: response.message,
            warnings: response.warnings,
            errors: [],
            data: buildPayloadData(pagedItems, {
              ownerId: ownerId as number,
              assigneeLabel,
              requestedStart,
              requestedLimit,
              totalBeforePaging: filtered.length,
            }),
            meta: {
              ...(response.meta ?? {}),
              source_endpoint: "/todos/list",
              requested_query: query,
              backlog_logic: {
                open_statuses: [...OPEN_STATUSES],
                requires_single_assignee: true,
                sort_order: [
                  "deadline_asc",
                  "no_deadline_nr_asc",
                  "id_or_external_ref_tiebreak",
                ],
              },
            },
            assignee_resolution: assigneeResolution,
            request: {
              method: "GET",
              path: "/todos/list",
              identifier: null,
            },
          };

          return createSuccessResult(
            payload,
            "tickets_backlog completed.",
            buildBacklogSummary(pagedItems, { assigneeLabel }),
          );
        } catch (error) {
          return createErrorResult(error, "tickets_backlog failed.");
        }
      }),
  );
}
