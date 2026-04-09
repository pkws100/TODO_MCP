/**
 * Resolves assignees from MCP-side routing config plus live Todos read data.
 */
import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import { FirmwareApiError } from "./response_parser.js";
import type { FirmwareRestClient } from "./rest_client.js";
import type { FirmwareIssue, ToolResponsePayload } from "./types.js";

interface RoutingAssigneeEntry {
  readonly id: number;
  readonly name: string;
  readonly aliases: string[];
}

interface DashboardUserStat {
  readonly person: string;
  readonly offen?: number;
  readonly erledigt_30?: number;
}

export interface AssigneeCatalogEntry {
  readonly id: number | null;
  readonly name: string;
  readonly assignable: boolean;
  readonly aliases: string[];
  readonly sources: string[];
  readonly open_count: number | null;
  readonly completed_last_30: number | null;
}

export interface AssigneeCatalogResult {
  readonly items: AssigneeCatalogEntry[];
  readonly warnings: FirmwareIssue[];
  readonly meta: Record<string, unknown>;
}

export interface AssigneeResolution {
  readonly id: number;
  readonly name: string;
  readonly matched_by: "explicit" | "assignee_hint" | "text" | "unassigned_fallback";
  readonly matched_term: string | null;
}

const UNASSIGNED_HINTS = [
  "ohne zuweisung",
  "keine zuweisung",
  "kein bearbeiter",
  "ohne verantwortlichen",
  "unassigned",
  "without assignee",
];

const routingSchema = z.object({
  assignees: z.array(z.object({
    id: z.number().int().positive(),
    name: z.string().min(1),
    aliases: z.array(z.string().min(1)).default([]),
  })),
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function asRecordArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry) => asRecord(entry))
    .filter((entry): entry is Record<string, unknown> => entry !== null);
}

function asDashboardStats(value: unknown): DashboardUserStat[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry) => asRecord(entry))
    .filter((entry): entry is Record<string, unknown> => entry !== null)
    .map((entry) => ({
      person: typeof entry.person === "string" ? entry.person : "",
      offen: typeof entry.offen === "number" ? entry.offen : undefined,
      erledigt_30: typeof entry.erledigt_30 === "number" ? entry.erledigt_30 : undefined,
    }))
    .filter((entry) => entry.person.trim().length > 0);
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

function tokenizeNormalized(value: string): string[] {
  return value.trim().length === 0 ? [] : value.split(" ");
}

function containsNormalizedPhrase(haystack: string, phrase: string): boolean {
  const haystackTokens = tokenizeNormalized(haystack);
  const phraseTokens = tokenizeNormalized(phrase);

  if (haystackTokens.length === 0 || phraseTokens.length === 0 || phraseTokens.length > haystackTokens.length) {
    return false;
  }

  for (let index = 0; index <= haystackTokens.length - phraseTokens.length; index += 1) {
    let matches = true;
    for (let offset = 0; offset < phraseTokens.length; offset += 1) {
      if (haystackTokens[index + offset] !== phraseTokens[offset]) {
        matches = false;
        break;
      }
    }

    if (matches) {
      return true;
    }
  }

  return false;
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))];
}

function buildWarningIssue(message: string, code = "ASSIGNEE_SOURCE_WARNING"): FirmwareIssue {
  return { code, message };
}

function limitText(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

type MutableCatalogEntry = {
  id: number | null;
  name: string;
  assignable: boolean;
  aliases: Set<string>;
  sources: Set<string>;
  open_count: number | null;
  completed_last_30: number | null;
};

export class AssigneeDirectory {
  private readonly routingPath: string;

  private readonly client: FirmwareRestClient;

  private readonly unassignedFallbackAssigneeId: number | null;

  public constructor(config: AppConfig, client: FirmwareRestClient) {
    this.routingPath = config.assigneeRoutingPath;
    this.client = client;
    this.unassignedFallbackAssigneeId = config.unassignedFallbackAssigneeId;
  }

  public async list(search?: string | null): Promise<AssigneeCatalogResult> {
    const routing = await this.loadRoutingEntries();
    const warnings: FirmwareIssue[] = [];
    const catalog = new Map<string, MutableCatalogEntry>();
    const nameToKey = new Map<string, string>();

    const ensureEntry = (params: {
      readonly key: string;
      readonly id: number | null;
      readonly name: string;
      readonly assignable: boolean;
      readonly aliases?: readonly string[];
      readonly source: string;
      readonly openCount?: number | null;
      readonly completedLast30?: number | null;
    }): MutableCatalogEntry => {
      const existing = catalog.get(params.key);
      if (existing) {
        existing.assignable = existing.assignable || params.assignable;
        if (params.id !== null && existing.id === null) {
          existing.id = params.id;
        }
        if (existing.name.length === 0 || (existing.sources.has("routing") && params.source !== "routing")) {
          existing.name = params.name;
        }
        for (const alias of params.aliases ?? []) {
          existing.aliases.add(alias);
        }
        existing.sources.add(params.source);
        if (params.openCount !== null && params.openCount !== undefined) {
          existing.open_count = params.openCount;
        }
        if (params.completedLast30 !== null && params.completedLast30 !== undefined) {
          existing.completed_last_30 = params.completedLast30;
        }
        if (params.name.trim().length > 0) {
          nameToKey.set(normalizeLookup(existing.name), params.key);
        }
        return existing;
      }

      const created: MutableCatalogEntry = {
        id: params.id,
        name: params.name,
        assignable: params.assignable,
        aliases: new Set(params.aliases ?? []),
        sources: new Set([params.source]),
        open_count: params.openCount ?? null,
        completed_last_30: params.completedLast30 ?? null,
      };
      catalog.set(params.key, created);
      nameToKey.set(normalizeLookup(created.name), params.key);
      return created;
    };

    for (const entry of routing) {
      ensureEntry({
        key: `id:${entry.id}`,
        id: entry.id,
        name: entry.name,
        assignable: true,
        aliases: entry.aliases,
        source: "routing",
      });
    }

    const [dashboardResponse, listResponse] = await Promise.all([
      this.client.get("/todos/dashboard"),
      this.client.get("/todos/list", { limit: 100 }),
    ]);

    if (dashboardResponse.success && dashboardResponse.errors.length === 0) {
      const root = asRecord(dashboardResponse.data);
      const stats = asDashboardStats(root?.user_stats);
      for (const stat of stats) {
        const normalizedName = normalizeLookup(stat.person);
        const key = nameToKey.get(normalizedName) ?? `name:${normalizedName}`;
        ensureEntry({
          key,
          id: null,
          name: stat.person,
          assignable: false,
          source: "dashboard",
          openCount: stat.offen ?? null,
          completedLast30: stat.erledigt_30 ?? null,
        });
      }
    } else {
      warnings.push(buildWarningIssue(`Dashboard source unavailable for assignees_list: ${dashboardResponse.message}`));
    }

    if (listResponse.success && listResponse.errors.length === 0) {
      const root = asRecord(listResponse.data);
      for (const item of asRecordArray(root?.items)) {
        const id = numberValue(item.hauptverantwortlicher);
        const label = stringValue(item.hauptverantwortlicher_label);
        if (label === null) {
          continue;
        }

        const normalizedName = normalizeLookup(label);
        const key = nameToKey.get(normalizedName)
          ?? (id !== null && id > 0
            ? `id:${id}`
            : `name:${normalizedName}`);
        const entry = ensureEntry({
          key,
          id: id !== null && id > 0 ? id : null,
          name: label,
          assignable: id !== null && id > 0,
          source: "tickets",
        });
        entry.aliases.add(label);
      }
    } else {
      warnings.push(buildWarningIssue(`Ticket list source unavailable for assignees_list: ${listResponse.message}`));
    }

    const items = [...catalog.values()]
      .map<AssigneeCatalogEntry>((entry) => ({
        id: entry.id,
        name: entry.name,
        assignable: entry.assignable && entry.id !== null,
        aliases: uniqueStrings([...entry.aliases]),
        sources: [...entry.sources].sort(),
        open_count: entry.open_count,
        completed_last_30: entry.completed_last_30,
      }))
      .filter((entry) => this.matchesSearch(entry, search ?? null))
      .sort((left, right) => {
        if (left.assignable !== right.assignable) {
          return left.assignable ? -1 : 1;
        }

        return left.name.localeCompare(right.name, "de");
      });

    return {
      items,
      warnings,
      meta: {
        routing_path: this.routingPath,
        sources: ["routing", "dashboard", "tickets"],
        search: search ?? null,
      },
    };
  }

  public async resolveBody(
    body: Record<string, unknown>,
    assigneeHint?: string | null,
  ): Promise<{ body: Record<string, unknown>; resolution: AssigneeResolution | null }> {
    const explicitAssignee = numberValue(body.hauptverantwortlicher);
    if (explicitAssignee !== null && explicitAssignee > 0) {
      return {
        body,
        resolution: {
          id: explicitAssignee,
          name: stringValue(body.hauptverantwortlicher_label) ?? `ID ${explicitAssignee}`,
          matched_by: "explicit",
          matched_term: null,
        },
      };
    }

    const catalog = await this.list(null);
    const assignable = catalog.items.filter((entry) => entry.assignable && entry.id !== null);
    const textBlob = [
      stringValue(body.title),
      stringValue(body.beschreibung1),
      stringValue(body.notizen1),
      stringValue(body.abschlussnotiz),
    ].filter((entry): entry is string => entry !== null).join(" ");

    const hintNormalized = assigneeHint ? normalizeLookup(assigneeHint) : "";
    const textNormalized = textBlob.length > 0 ? normalizeLookup(textBlob) : "";
    const unassignedHint = hintNormalized.length > 0
      ? UNASSIGNED_HINTS.find((entry) => {
        const normalizedEntry = normalizeLookup(entry);
        return containsNormalizedPhrase(hintNormalized, normalizedEntry)
          || containsNormalizedPhrase(normalizedEntry, hintNormalized);
      }) ?? null
      : null;

    if (unassignedHint !== null) {
      if (this.unassignedFallbackAssigneeId === null) {
        throw new FirmwareApiError(
          "Unassigned ticket creation is not configured. Set MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID because the Firmware REST API still requires hauptverantwortlicher.",
          {
            ok: false,
            code: "ASSIGNEE_UNASSIGNED_NOT_CONFIGURED",
            message: "Unassigned ticket creation is not configured.",
            warnings: catalog.warnings,
            errors: [
              {
                code: "ASSIGNEE_UNASSIGNED_NOT_CONFIGURED",
                message: "Set MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID to route 'Ohne Zuweisung' requests to a triage owner because the Firmware REST API still requires hauptverantwortlicher.",
              },
            ],
            data: {
              assignee_hint: assigneeHint ?? null,
              matched_unassigned_hint: unassignedHint,
            },
            meta: catalog.meta,
          },
        );
      }

      const fallbackEntry = assignable.find((entry) => entry.id === this.unassignedFallbackAssigneeId) ?? null;

      return {
        body: {
          ...body,
          hauptverantwortlicher: this.unassignedFallbackAssigneeId,
        },
        resolution: {
          id: this.unassignedFallbackAssigneeId,
          name: fallbackEntry?.name ?? `ID ${this.unassignedFallbackAssigneeId}`,
          matched_by: "unassigned_fallback",
          matched_term: unassignedHint,
        },
      };
    }

    type Match = {
      readonly entry: AssigneeCatalogEntry;
      readonly score: number;
      readonly matchedBy: "assignee_hint" | "text";
      readonly matchedTerm: string;
    };

    const matches: Match[] = [];
    for (const entry of assignable) {
      const lookupTerms = uniqueStrings([entry.name, ...entry.aliases]).map(normalizeLookup);
      for (const term of lookupTerms) {
        if (
          hintNormalized.length > 0
          && (
            containsNormalizedPhrase(hintNormalized, term)
            || containsNormalizedPhrase(term, hintNormalized)
          )
        ) {
          matches.push({
            entry,
            score: 1_000 + term.length,
            matchedBy: "assignee_hint",
            matchedTerm: term,
          });
        }

        if (textNormalized.length > 0 && containsNormalizedPhrase(textNormalized, term)) {
          matches.push({
            entry,
            score: 500 + term.length,
            matchedBy: "text",
            matchedTerm: term,
          });
        }
      }
    }

    const bestById = new Map<number, Match>();
    for (const match of matches) {
      const id = match.entry.id as number;
      const existing = bestById.get(id);
      if (!existing || match.score > existing.score) {
        bestById.set(id, match);
      }
    }

    const sortedMatches = [...bestById.values()].sort((left, right) => right.score - left.score);
    if (sortedMatches.length === 0) {
      const preview = assignable.slice(0, 5).map((entry) => `${entry.name} (${entry.id})`).join(", ");
      throw new FirmwareApiError(
        "Could not resolve hauptverantwortlicher from the request. Use assignees_list or provide assignee_hint.",
        {
          ok: false,
          code: "ASSIGNEE_UNRESOLVED",
          message: "Could not resolve hauptverantwortlicher from the request.",
          warnings: catalog.warnings,
          errors: [
            {
              code: "ASSIGNEE_UNRESOLVED",
              message: "Provide hauptverantwortlicher directly, set assignee_hint, or call assignees_list first.",
            },
          ],
          data: {
            assignee_hint: assigneeHint ?? null,
            available_assignees_preview: preview,
          },
          meta: catalog.meta,
        },
      );
    }

    const best = sortedMatches[0];
    const second = sortedMatches[1];
    if (second && second.score === best.score && second.entry.id !== best.entry.id) {
      throw new FirmwareApiError(
        "The assignee hint matched multiple responsibles. Use assignees_list or a more specific assignee_hint.",
        {
          ok: false,
          code: "ASSIGNEE_AMBIGUOUS",
          message: "The assignee hint matched multiple responsibles.",
          warnings: catalog.warnings,
          errors: [
            {
              code: "ASSIGNEE_AMBIGUOUS",
              message: `Matches: ${best.entry.name} (${best.entry.id}), ${second.entry.name} (${second.entry.id}). Use assignees_list or a more specific assignee_hint.`,
            },
          ],
          data: {
            assignee_hint: assigneeHint ?? null,
          },
          meta: catalog.meta,
        },
      );
    }

    return {
      body: {
        ...body,
        hauptverantwortlicher: best.entry.id,
      },
      resolution: {
        id: best.entry.id as number,
        name: best.entry.name,
        matched_by: best.matchedBy,
        matched_term: best.matchedTerm,
      },
    };
  }

  private async loadRoutingEntries(): Promise<RoutingAssigneeEntry[]> {
    let content: string;

    try {
      content = await readFile(this.routingPath, "utf8");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Unable to read MCP assignee routing file at ${this.routingPath}: ${message}`);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(content);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Invalid JSON in assignee routing file ${this.routingPath}: ${message}`);
    }

    const parsed = routingSchema.safeParse(parsedJson);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((issue) => `${issue.path.join(".") || "routing"}: ${issue.message}`)
        .join("; ");
      throw new Error(`Invalid assignee routing file ${this.routingPath}: ${issues}`);
    }

    return parsed.data.assignees.map((entry) => ({
      id: entry.id,
      name: entry.name.trim(),
      aliases: uniqueStrings(entry.aliases),
    }));
  }

  private matchesSearch(entry: AssigneeCatalogEntry, search: string | null): boolean {
    if (!search || search.trim().length === 0) {
      return true;
    }

    const normalizedSearch = normalizeLookup(search);
    if (normalizedSearch.length === 0) {
      return true;
    }

    const haystacks = [
      entry.name,
      ...(entry.id !== null ? [String(entry.id)] : []),
      ...entry.aliases,
    ].map(normalizeLookup);

    return haystacks.some((haystack) => containsNormalizedPhrase(haystack, normalizedSearch));
  }
}
