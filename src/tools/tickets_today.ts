/**
 * Registers the tickets_today tool for due-today, overdue and near-deadline open tickets.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AssigneeResolution } from "../assignee_resolver.js";
import { createErrorResult, createSuccessResult, assertSuccessfulResponse } from "../response_parser.js";
import type { ToolResponsePayload } from "../types.js";
import {
  buildQuery,
  ticketsTodayInputSchema,
  ticketsTodayInputShape,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

const DEFAULT_DAYS_AHEAD = 3;
const OPEN_STATUSES = new Set(["neu", "in_bearbeitung", "wartet"]);

type TodayBucket = "ueberfaellig" | "heute" | "demnaechst";

interface TodayTicketRecord extends Record<string, unknown> {
  readonly today_bucket: TodayBucket;
  readonly today_bucket_label: string;
  readonly today_sort_key: string;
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

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = new Date(year, month, day);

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

function classifyDeadline(deadline: Date, today: Date, latestIncluded: Date): TodayBucket | null {
  if (deadline.getTime() < today.getTime()) {
    return "ueberfaellig";
  }

  if (deadline.getTime() === today.getTime()) {
    return "heute";
  }

  if (deadline.getTime() <= latestIncluded.getTime()) {
    return "demnaechst";
  }

  return null;
}

function bucketLabel(bucket: TodayBucket): string {
  switch (bucket) {
    case "ueberfaellig":
      return "Ueberfaellig";
    case "heute":
      return "Heute";
    case "demnaechst":
      return "Demnaechst";
    default:
      return bucket;
  }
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
    deadline ? `Faellig ${deadline}` : null,
  ].filter((value): value is string => value !== null);

  return parts.join(" | ");
}

function buildTodaySummary(
  items: readonly TodayTicketRecord[],
  params: {
    readonly daysAhead: number;
    readonly assigneeLabel: string | null;
  },
): string {
  const overdue = items.filter((item) => item.today_bucket === "ueberfaellig");
  const dueToday = items.filter((item) => item.today_bucket === "heute");
  const upcoming = items.filter((item) => item.today_bucket === "demnaechst");

  if (items.length === 0) {
    return params.assigneeLabel
      ? `tickets_today fuer ${params.assigneeLabel}: Keine offenen Tickets mit naher Deadline gefunden.`
      : "tickets_today: Keine offenen Tickets mit naher Deadline gefunden.";
  }

  const preview = items
    .slice(0, 5)
    .map((item) => `${bucketLabel(item.today_bucket)}: ${summarizeTicket(item)}`)
    .join("; ");

  return [
    params.assigneeLabel
      ? `tickets_today fuer ${params.assigneeLabel}: ${items.length} offene Tickets mit Deadline bis in ${params.daysAhead} Tagen.`
      : `tickets_today: ${items.length} offene Tickets mit Deadline bis in ${params.daysAhead} Tagen.`,
    `Ueberfaellig ${overdue.length}, heute ${dueToday.length}, demnaechst ${upcoming.length}.`,
    `Top-Tickets: ${preview}.`,
  ].join(" ");
}

function buildPayloadData(
  items: readonly TodayTicketRecord[],
  params: {
    readonly daysAhead: number;
    readonly ownerId: number | null;
    readonly assigneeLabel: string | null;
    readonly requestedStart: number;
    readonly requestedLimit: number | null;
    readonly totalBeforePaging: number;
    readonly today: Date;
    readonly latestIncluded: Date;
  },
): Record<string, unknown> {
  const group = (bucket: TodayBucket): TodayTicketRecord[] => items.filter((item) => item.today_bucket === bucket);

  return {
    count: items.length,
    total_before_paging: params.totalBeforePaging,
    days_ahead: params.daysAhead,
    owner_filter: params.ownerId,
    assignee_label: params.assigneeLabel,
    today: isoDate(params.today),
    latest_included_date: isoDate(params.latestIncluded),
    items,
    groups: {
      ueberfaellig: group("ueberfaellig"),
      heute: group("heute"),
      demnaechst: group("demnaechst"),
    },
    paging: {
      start: params.requestedStart,
      limit: params.requestedLimit,
    },
  };
}

export function registerTicketsTodayTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_today",
    {
      title: "Tickets Today",
      description: "List open tickets that are overdue, due today or due soon, with optional assignee filtering.",
      inputSchema: ticketsTodayInputShape,
    },
    async (input) =>
      withParsedInput("tickets_today", ticketsTodayInputSchema, input, async (parsedInput) => {
        try {
          const daysAhead = parsedInput.days_ahead ?? DEFAULT_DAYS_AHEAD;
          const query = buildQuery(parsedInput, ["days_ahead", "assignee_hint", "owner_id", "limit", "start"]);
          const response = await context.client.get("/todos/list", query);
          assertSuccessfulResponse(response, "tickets_today failed.");

          const root = asRecord(response.data);
          const items = asRecordArray(root?.items);
          const today = startOfLocalDay(new Date());
          const latestIncluded = addDays(today, daysAhead);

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

          const filtered = items
            .filter((item) => OPEN_STATUSES.has(normalizeStatus(item.status_label ?? item.status) ?? ""))
            .map((item) => {
              const deadlineDate = parseDeadlineDate(item);
              if (!deadlineDate) {
                return null;
              }

              const bucket = classifyDeadline(deadlineDate, today, latestIncluded);
              if (!bucket) {
                return null;
              }

              if (ownerId !== null) {
                const itemOwner = numberValue(item.hauptverantwortlicher);
                if (itemOwner !== ownerId) {
                  return null;
                }
              }

              return {
                ...item,
                today_bucket: bucket,
                today_bucket_label: bucketLabel(bucket),
                today_sort_key: isoDate(deadlineDate),
              } satisfies TodayTicketRecord;
            })
            .filter((item): item is TodayTicketRecord => item !== null)
            .sort((left, right) => {
              const sortKey = left.today_sort_key.localeCompare(right.today_sort_key);
              if (sortKey !== 0) {
                return sortKey;
              }

              const leftNr = numberValue(left.nr) ?? Number.MAX_SAFE_INTEGER;
              const rightNr = numberValue(right.nr) ?? Number.MAX_SAFE_INTEGER;
              return leftNr - rightNr;
            });

          const requestedStart = parsedInput.start ?? 0;
          const requestedLimit = parsedInput.limit ?? null;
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
              daysAhead,
              ownerId,
              assigneeLabel,
              requestedStart,
              requestedLimit,
              totalBeforePaging: filtered.length,
              today,
              latestIncluded,
            }),
            meta: {
              ...(response.meta ?? {}),
              source_endpoint: "/todos/list",
              requested_query: query,
              today_logic: {
                open_statuses: [...OPEN_STATUSES],
                include_overdue: true,
                include_today: true,
                days_ahead: daysAhead,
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
            "tickets_today completed.",
            buildTodaySummary(pagedItems, {
              daysAhead,
              assigneeLabel,
            }),
          );
        } catch (error) {
          return createErrorResult(error, "tickets_today failed.");
        }
      }),
  );
}
