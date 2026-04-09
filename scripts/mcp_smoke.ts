/**
 * Runs MCP-level smoke checks against the built server over STDIO or authenticated HTTP.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

type Mode = "read" | "write";
type TransportMode = "stdio" | "http";

const SMOKE_PDF_BASE64 =
  "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCAyMDAgMjAwXSAvQ29udGVudHMgNCAwIFIgPj4KZW5kb2JqCjQgMCBvYmoKPDwgL0xlbmd0aCA0NCA+PgpzdHJlYW0KQlQKL0YxIDEyIFRmCjcyIDEyMCBUZAooU21va2UgUERGKSBUagpFVAplbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA1CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAxMCAwMDAwMCBuIAowMDAwMDAwMDYxIDAwMDAwIG4gCjAwMDAwMDAxMTggMDAwMDAgbiAKMDAwMDAwMDIxMyAwMDAwMCBuIAp0cmFpbGVyCjw8IC9Sb290IDEgMCBSIC9TaXplIDUgPj4Kc3RhcnR4cmVmCjMwOQolJUVPRgo=";

interface ParsedArgs {
  readonly mode: Mode;
  readonly transport: TransportMode;
}

interface ToolCallResult {
  readonly content?: Array<{ readonly type: string; readonly text?: string }>;
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

interface HttpServerHandle {
  readonly child: ChildProcess;
  readonly url: URL;
  readonly token: string;
  readonly stop: () => Promise<void>;
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  const modeIndex = argv.findIndex((argument) => argument === "--mode");
  const transportIndex = argv.findIndex((argument) => argument === "--transport");
  const modeValue = modeIndex >= 0 ? argv[modeIndex + 1] : undefined;
  const transportValue = transportIndex >= 0 ? argv[transportIndex + 1] : undefined;

  return {
    mode: modeValue === "write" ? "write" : "read",
    transport: transportValue === "http" ? "http" : "stdio",
  };
}

function log(message: string): void {
  process.stdout.write(`${message}\n`);
}

function envStrings(
  source: NodeJS.ProcessEnv,
  overrides: Record<string, string>,
): Record<string, string> {
  const entries = Object.entries(source).filter((entry): entry is [string, string] => entry[1] !== undefined);
  return Object.fromEntries([...entries, ...Object.entries(overrides)]);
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

function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function getContentText(result: ToolCallResult): string {
  const text = result.content?.find((entry) => entry.type === "text")?.text?.trim();
  ensure(text && text.length > 0, "Tool result did not include text content.");
  return text;
}

function getStructuredContent(result: ToolCallResult): Record<string, unknown> {
  const structured = asRecord(result.structuredContent);
  ensure(structured, "Tool result did not include structuredContent.");
  return structured;
}

function assertToolSuccess(name: string, result: ToolCallResult): Record<string, unknown> {
  if (result.isError) {
    throw new Error(`${name} returned isError=true.`);
  }

  const structured = getStructuredContent(result);
  ensure(structured.ok === true, `${name} returned ok=false.`);
  return structured;
}

function assertHasModelFriendlyText(name: string, result: ToolCallResult): Record<string, unknown> {
  const structured = assertToolSuccess(name, result);
  const text = getContentText(result);
  const message = stringValue(structured.message);

  ensure(text.length > 24, `${name} returned unexpectedly short text content.`);
  ensure(text !== message, `${name} returned only the raw Firmware message without a summary.`);

  return structured;
}

function pickIdentifierFromTicketItemsResult(result: ToolCallResult, sourceName: string): Record<string, string | number> {
  const structured = getStructuredContent(result);
  const data = asRecord(structured.data);
  const firstItem = asRecordArray(data?.items)[0];

  ensure(firstItem, `${sourceName} returned no items.`);

  if (firstItem.external_ref !== undefined && stringValue(firstItem.external_ref) !== null) {
    return { external_ref: stringValue(firstItem.external_ref) as string };
  }

  if (firstItem.id !== undefined) {
    return { id: Number(firstItem.id) };
  }

  if (firstItem.nr !== undefined) {
    return { nr: Number(firstItem.nr) };
  }

  throw new Error(`${sourceName} did not return a usable identifier.`);
}

function pickAttachmentId(result: ToolCallResult): number {
  const structured = getStructuredContent(result);
  const data = asRecord(structured.data);
  const firstItem = asRecordArray(data?.items)[0];
  const attachmentId = firstItem?.attachment_id;

  ensure(typeof attachmentId === "number", "attachments_list did not return attachment_id.");
  return attachmentId;
}

function normalizeStatusForAssertion(value: unknown): string | null {
  const text = stringValue(value);
  if (text === null) {
    return null;
  }

  const normalized = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");

  if (normalized === "new") {
    return "neu";
  }

  return normalized.length > 0 ? normalized : null;
}

function ticketStatusFromStructured(result: Record<string, unknown>): string | null {
  const ticket = asRecord(result.ticket);
  return normalizeStatusForAssertion(ticket?.status) ?? normalizeStatusForAssertion(ticket?.status_label);
}

function assertTicketStatus(name: string, result: Record<string, unknown>, expected: string): void {
  const actual = ticketStatusFromStructured(result);
  ensure(actual === expected, `${name} should validate ticket status ${expected}, got ${actual ?? "<missing>"}.`);
}

function ticketExternalRefFromStructured(result: Record<string, unknown>): string | null {
  const ticket = asRecord(result.ticket);
  return stringValue(ticket?.external_ref);
}

function requestExternalRefFromStructured(result: Record<string, unknown>): string | null {
  const request = asRecord(result.request);
  const identifier = asRecord(request?.identifier);
  return stringValue(identifier?.external_ref);
}

function assigneeId(): number {
  const raw = process.env.SMOKE_HAUPTVERANTWORTLICHER;
  const parsed = raw ? Number(raw) : Number.NaN;

  ensure(Number.isFinite(parsed), "Set SMOKE_HAUPTVERANTWORTLICHER for MCP write smoke checks.");
  return parsed;
}

function fallbackAssigneeId(): number {
  const raw = process.env.MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID;
  const parsed = raw ? Number(raw) : Number.NaN;

  ensure(Number.isFinite(parsed), "Set MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID for unassigned MCP write smoke checks.");
  return parsed;
}

async function withTemporaryStdioClient(
  overrides: Record<string, string>,
  callback: (client: Client) => Promise<void>,
): Promise<void> {
  const temporaryClient = new Client({ name: "todos-mcp-smoke-temp", version: "0.1.0" });
  const transport = new StdioClientTransport({
    command: "node",
    args: ["dist/src/index.js"],
    cwd: process.cwd(),
    env: envStrings(process.env, {
      MCP_STDIO_ENABLED: "true",
      MCP_HTTP_ENABLED: "false",
      ...overrides,
    }),
    stderr: "pipe",
  });

  await temporaryClient.connect(transport);

  try {
    await callback(temporaryClient);
  } finally {
    await temporaryClient.close();
  }
}

async function startHttpServer(): Promise<HttpServerHandle> {
  const port = process.env.MCP_SMOKE_HTTP_PORT ?? "8791";
  const token = process.env.MCP_SMOKE_HTTP_BEARER_TOKEN
    ?? process.env.MCP_HTTP_BEARER_TOKEN
    ?? "SMOKE_HTTP_TOKEN";
  const basePath = process.env.MCP_HTTP_BASE_PATH ?? "/mcp";
  const url = new URL(`http://127.0.0.1:${port}${basePath}`);
  const child = spawn(
    "node",
    ["dist/src/index.js"],
    {
      cwd: process.cwd(),
      env: envStrings(process.env, {
        MCP_STDIO_ENABLED: "false",
        MCP_HTTP_ENABLED: "true",
        MCP_HTTP_HOST: "127.0.0.1",
        MCP_HTTP_PORT: port,
        MCP_HTTP_BEARER_TOKEN: token,
      }),
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  const stdout: string[] = [];
  const stderr: string[] = [];
  child.stdout?.on("data", (chunk) => {
    stdout.push(String(chunk));
  });
  child.stderr?.on("data", (chunk) => {
    stderr.push(String(chunk));
  });

  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`HTTP smoke server exited early. stderr: ${stderr.join("") || "<empty>"}`);
    }

    try {
      const response = await fetch(`${url.toString()}/health`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        return {
          child,
          url,
          token,
          stop: async () => {
            child.kill("SIGTERM");
            await Promise.race([
              new Promise<void>((resolve) => {
                child.once("exit", () => resolve());
              }),
              delay(5_000).then(() => {
                if (child.exitCode === null) {
                  child.kill("SIGKILL");
                }
              }),
            ]);
          },
        };
      }
    } catch {
      // Retry until the local HTTP server is ready.
    }

    await delay(500);
  }

  child.kill("SIGKILL");
  throw new Error(`Timed out waiting for local HTTP smoke server. stdout: ${stdout.join("")} stderr: ${stderr.join("")}`);
}

async function runReadChecks(client: Client): Promise<void> {
  const tools = await client.listTools();
  ensure(tools.tools.length === 21, `Expected 21 tools, got ${tools.tools.length}.`);
  log(`tools/list: ${tools.tools.length} tools`);

  const health = await client.callTool({ name: "health", arguments: {} }) as ToolCallResult;
  assertHasModelFriendlyText("health", health);
  log(`health: ${getContentText(health)}`);

  const assigneesList = await client.callTool({
    name: "assignees_list",
    arguments: {},
  }) as ToolCallResult;
  assertHasModelFriendlyText("assignees_list", assigneesList);
  log(`assignees_list: ${getContentText(assigneesList)}`);

  const assigneesListIt = await client.callTool({
    name: "assignees_list",
    arguments: { search: "IT" },
  }) as ToolCallResult;
  assertHasModelFriendlyText("assignees_list IT", assigneesListIt);
  log(`assignees_list IT: ${getContentText(assigneesListIt)}`);

  const ticketsList = await client.callTool({
    name: "tickets_list",
    arguments: {},
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_list", ticketsList);
  log(`tickets_list: ${getContentText(ticketsList)}`);

  const ticketsListAll = await client.callTool({
    name: "tickets_list",
    arguments: { scope: "all", limit: 5 },
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_list all", ticketsListAll);
  log(`tickets_list all: ${getContentText(ticketsListAll)}`);

  const ticketsToday = await client.callTool({
    name: "tickets_today",
    arguments: {},
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_today", ticketsToday);
  log(`tickets_today: ${getContentText(ticketsToday)}`);

  const ticketsTodayIt = await client.callTool({
    name: "tickets_today",
    arguments: { assignee_hint: "IT Abteilung", days_ahead: 3, limit: 3 },
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_today IT", ticketsTodayIt);
  log(`tickets_today IT: ${getContentText(ticketsTodayIt)}`);

  const ticketsBacklogIt = await client.callTool({
    name: "tickets_backlog",
    arguments: { assignee_hint: "IT Abteilung", limit: 5 },
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_backlog IT", ticketsBacklogIt);
  log(`tickets_backlog IT: ${getContentText(ticketsBacklogIt)}`);

  const ticketsNext = await client.callTool({
    name: "tickets_next",
    arguments: {},
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_next", ticketsNext);
  log(`tickets_next: ${getContentText(ticketsNext)}`);

  const ticketsNextIt = await client.callTool({
    name: "tickets_next",
    arguments: { assignee_hint: "IT Abteilung", after_days: 3, limit: 1 },
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_next IT", ticketsNextIt);
  log(`tickets_next IT: ${getContentText(ticketsNextIt)}`);

  const ticketsListNeu = await client.callTool({
    name: "tickets_list",
    arguments: { status: "neu", limit: 3 },
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_list neu", ticketsListNeu);
  log(`tickets_list neu: ${getContentText(ticketsListNeu)}`);

  const ticketsSearch = await client.callTool({
    name: "tickets_search",
    arguments: { search: "ticket", limit: 3 },
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_search", ticketsSearch);
  log(`tickets_search: ${getContentText(ticketsSearch)}`);

  const identifier = pickIdentifierFromTicketItemsResult(ticketsList, "tickets_list");

  const ticketsGet = await client.callTool({
    name: "tickets_get",
    arguments: identifier,
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_get", ticketsGet);
  log(`tickets_get: ${getContentText(ticketsGet)}`);

  const ticketsGetFull = await client.callTool({
    name: "tickets_get",
    arguments: { ...identifier, full_description: true },
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_get full", ticketsGetFull);
  log(`tickets_get full: ${getContentText(ticketsGetFull)}`);

  const ticketsAnalyze = await client.callTool({
    name: "tickets_analyze",
    arguments: identifier,
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_analyze", ticketsAnalyze);
  log(`tickets_analyze: ${getContentText(ticketsAnalyze)}`);

  const ticketsActivity = await client.callTool({
    name: "tickets_activity",
    arguments: identifier,
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_activity", ticketsActivity);
  log(`tickets_activity: ${getContentText(ticketsActivity)}`);

  const customersSearch = await client.callTool({
    name: "customers_search",
    arguments: { search: "max", limit: 3 },
  }) as ToolCallResult;
  assertHasModelFriendlyText("customers_search", customersSearch);
  log(`customers_search: ${getContentText(customersSearch)}`);

  const attachmentsList = await client.callTool({
    name: "attachments_list",
    arguments: identifier,
  }) as ToolCallResult;
  assertHasModelFriendlyText("attachments_list", attachmentsList);
  log(`attachments_list: ${getContentText(attachmentsList)}`);
}

async function runWriteChecks(client: Client): Promise<void> {
  ensure(process.env.SMOKE_ENABLE_WRITES === "true", "Set SMOKE_ENABLE_WRITES=true before running MCP write smoke checks.");
  const assignee = assigneeId();
  const fallbackAssignee = fallbackAssigneeId();
  const externalRef = `mcp-predeploy-${Date.now()}`;
  const generatedCreateTitle = "MCP auto external_ref smoke ticket";
  const unresolvedExternalRef = `${externalRef}-unresolved`;
  const unassignedExternalRef = `${externalRef}-unassigned`;

  const unresolvedCreate = await client.callTool({
    name: "tickets_create",
    arguments: {
      external_ref: unresolvedExternalRef,
      payload: {
        title: "MCP unresolved assignee smoke ticket",
        beschreibung1: "This draft intentionally avoids any assignee hint.",
      },
    },
  }) as ToolCallResult;
  ensure(unresolvedCreate.isError === true, "tickets_create without assignee resolution should fail.");
  const unresolvedErrorText = JSON.stringify(unresolvedCreate).toLowerCase();
  ensure(
    unresolvedErrorText.includes("assignees_list") || unresolvedErrorText.includes("assignee_hint"),
    "Unresolved assignee error should point to assignees_list.",
  );
  log(`tickets_create unresolved: ${getContentText(unresolvedCreate)}`);

  const autoGeneratedCreate = await client.callTool({
    name: "tickets_create",
    arguments: {
      assignee_hint: "Herr Pittroff",
      title: generatedCreateTitle,
      description: "Created without external_ref so the MCP server must generate one.",
      note: "Generated external_ref coverage.",
    },
  }) as ToolCallResult;
  const autoGeneratedCreateStructured = assertToolSuccess("tickets_create generated external_ref", autoGeneratedCreate);
  const generatedExternalRef = stringValue(autoGeneratedCreateStructured.generated_external_ref);
  ensure(generatedExternalRef !== null, "tickets_create without external_ref should return generated_external_ref.");
  ensure(generatedExternalRef.startsWith("mcp-create-"), "Generated external_ref should use the mcp-create- prefix.");
  ensure(requestExternalRefFromStructured(autoGeneratedCreateStructured) === generatedExternalRef, "Request identifier should expose the generated external_ref.");
  ensure(ticketExternalRefFromStructured(autoGeneratedCreateStructured) === generatedExternalRef, "Validated ticket should carry the generated external_ref.");
  const generatedRetryCount = numberValue(autoGeneratedCreateStructured.validation_retries_used);
  ensure(generatedRetryCount !== null && generatedRetryCount >= 0, "Generated create should report validation_retries_used.");
  log(`tickets_create generated external_ref: ${getContentText(autoGeneratedCreate)}`);

  await withTemporaryStdioClient(
    { MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID: "" },
    async (temporaryClient) => {
      const unassignedWithoutConfig = await temporaryClient.callTool({
        name: "tickets_create",
        arguments: {
          external_ref: `${externalRef}-unassigned-missing-config`,
          assignee_hint: "Ohne Zuweisung",
          title: "MCP unassigned missing-config smoke ticket",
          description: "This draft verifies that unassigned routing fails cleanly when no fallback is configured.",
        },
      }) as ToolCallResult;
      ensure(unassignedWithoutConfig.isError === true, "tickets_create with unassigned hint should fail without fallback config.");
      const unassignedWithoutConfigText = JSON.stringify(unassignedWithoutConfig).toLowerCase();
      ensure(
        unassignedWithoutConfigText.includes("assignee_unassigned_not_configured")
          || unassignedWithoutConfigText.includes("mcp_unassigned_fallback_assignee_id"),
        "Unassigned missing-config error should mention MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID.",
      );
      log(`tickets_create unassigned missing-config: ${getContentText(unassignedWithoutConfig)}`);
    },
  );

  const created = await client.callTool({
    name: "tickets_create",
    arguments: {
      external_ref: externalRef,
      assignee_hint: "IT Abteilung",
      status: "Open",
      title: "MCP predeploy smoke ticket",
      description: "Created through MCP write smoke verification for the IT department.",
      note: "Created from helper-field mapping smoke coverage.",
    },
  }) as ToolCallResult;
  const createdStructured = assertToolSuccess("tickets_create", created);
  assertTicketStatus("tickets_create", createdStructured, "neu");
  ensure(stringValue(createdStructured.generated_external_ref) === null, "tickets_create with explicit external_ref should not report generated_external_ref.");
  ensure(requestExternalRefFromStructured(createdStructured) === externalRef, "tickets_create should keep the explicit external_ref in the request identifier.");
  ensure(ticketExternalRefFromStructured(createdStructured) === externalRef, "Validated ticket should preserve the explicit external_ref.");
  log(`tickets_create: ${getContentText(created)}`);

  const unassignedCreated = await client.callTool({
    name: "tickets_create",
    arguments: {
      external_ref: unassignedExternalRef,
      assignee_hint: "Ohne Zuweisung",
      title: "MCP unassigned fallback smoke ticket",
      description: "Created through MCP write smoke verification for the unassigned fallback flow.",
      note: "Should route to the configured triage fallback owner.",
    },
  }) as ToolCallResult;
  const unassignedCreatedStructured = assertToolSuccess("tickets_create unassigned fallback", unassignedCreated);
  const unassignedResolution = asRecord(unassignedCreatedStructured.assignee_resolution);
  ensure(unassignedResolution?.matched_by === "unassigned_fallback", "Unassigned create should report matched_by=unassigned_fallback.");
  ensure(Number(unassignedResolution?.id) === fallbackAssignee, "Unassigned create should resolve to the configured fallback assignee.");
  const unassignedTicket = asRecord(unassignedCreatedStructured.ticket);
  ensure(Number(unassignedTicket?.hauptverantwortlicher) === fallbackAssignee, "Unassigned create validation should show the fallback hauptverantwortlicher.");
  log(`tickets_create unassigned fallback: ${getContentText(unassignedCreated)}`);

  const upserted = await client.callTool({
    name: "tickets_upsert",
    arguments: {
      external_ref: externalRef,
      assignee_hint: "IT Abteilung",
      status: "offen",
      title: "MCP predeploy smoke ticket",
      description: "Upserted through MCP write smoke verification for the IT department.",
    },
  }) as ToolCallResult;
  const upsertedStructured = assertToolSuccess("tickets_upsert", upserted);
  assertTicketStatus("tickets_upsert", upsertedStructured, "neu");
  log(`tickets_upsert: ${getContentText(upserted)}`);

  const updated = await client.callTool({
    name: "tickets_update",
    arguments: {
      external_ref: externalRef,
      assignee_hint: "IT Abteilung",
      status: "active",
      description: "Updated through MCP write smoke verification for the IT department.",
      internal_note: "Updated from helper-field mapping smoke coverage.",
    },
  }) as ToolCallResult;
  const updatedStructured = assertToolSuccess("tickets_update", updated);
  assertTicketStatus("tickets_update", updatedStructured, "neu");
  log(`tickets_update: ${getContentText(updated)}`);

  const payloadStatusUpdated = await client.callTool({
    name: "tickets_update",
    arguments: {
      external_ref: externalRef,
      assignee_hint: "IT Abteilung",
      payload: {
        status: "Open",
        notizen1: "Payload status regression coverage.",
      },
    },
  }) as ToolCallResult;
  const payloadStatusUpdatedStructured = assertToolSuccess("tickets_update payload status", payloadStatusUpdated);
  assertTicketStatus("tickets_update payload status", payloadStatusUpdatedStructured, "neu");
  log(`tickets_update payload status: ${getContentText(payloadStatusUpdated)}`);

  const assigned = await client.callTool({
    name: "tickets_assign",
    arguments: {
      external_ref: externalRef,
      assignee_hint: "IT Abteilung",
      participant_ids: [assignee],
    },
  }) as ToolCallResult;
  assertToolSuccess("tickets_assign", assigned);
  log(`tickets_assign: ${getContentText(assigned)}`);

  const commented = await client.callTool({
    name: "tickets_add_comment",
    arguments: {
      external_ref: externalRef,
      comment: `MCP predeploy smoke comment at ${new Date().toISOString()}.`,
    },
  }) as ToolCallResult;
  assertToolSuccess("tickets_add_comment", commented);
  log(`tickets_add_comment: ${getContentText(commented)}`);

  const uploaded = await client.callTool({
    name: "attachments_upload",
    arguments: {
      external_ref: externalRef,
      filename: "mcp-predeploy-smoke.pdf",
      content_type: "application/pdf",
      content: SMOKE_PDF_BASE64,
    },
  }) as ToolCallResult;
  assertToolSuccess("attachments_upload", uploaded);
  log(`attachments_upload: ${getContentText(uploaded)}`);

  const attachmentsList = await client.callTool({
    name: "attachments_list",
    arguments: {
      external_ref: externalRef,
    },
  }) as ToolCallResult;
  assertHasModelFriendlyText("attachments_list (write flow)", attachmentsList);
  log(`attachments_list: ${getContentText(attachmentsList)}`);
  const attachmentId = pickAttachmentId(attachmentsList);

  const downloaded = await client.callTool({
    name: "attachments_download_base64",
    arguments: {
      external_ref: externalRef,
      attachment_id: attachmentId,
    },
  }) as ToolCallResult;
  assertToolSuccess("attachments_download_base64", downloaded);
  log(`attachments_download_base64: ${getContentText(downloaded)}`);

  const deleted = await client.callTool({
    name: "attachments_delete",
    arguments: {
      external_ref: externalRef,
      attachment_id: attachmentId,
    },
  }) as ToolCallResult;
  assertToolSuccess("attachments_delete", deleted);
  log(`attachments_delete: ${getContentText(deleted)}`);

  const ambiguousOpenStatus = await client.callTool({
    name: "tickets_set_status",
    arguments: {
      external_ref: externalRef,
      status: "open",
    },
  }) as ToolCallResult;
  ensure(ambiguousOpenStatus.isError === true, "tickets_set_status open should stay ambiguous.");
  const ambiguousOpenStatusText = JSON.stringify(ambiguousOpenStatus).toLowerCase();
  ensure(
    ambiguousOpenStatusText.includes("ambiguous")
      || ambiguousOpenStatusText.includes("only accepted for tickets_create")
      || ambiguousOpenStatusText.includes("tickets_upsert"),
    "tickets_set_status open error should explain that open/offen stays ambiguous here.",
  );
  log(`tickets_set_status ambiguous open: ${getContentText(ambiguousOpenStatus)}`);

  const completedWithoutNote = await client.callTool({
    name: "tickets_set_status",
    arguments: {
      external_ref: externalRef,
      status: "completed",
    },
  }) as ToolCallResult;
  ensure(completedWithoutNote.isError === true, "tickets_set_status completed without close note should fail.");
  const completedWithoutNoteText = JSON.stringify(completedWithoutNote).toLowerCase();
  ensure(
    completedWithoutNoteText.includes("close_note")
      || completedWithoutNoteText.includes("abschlussnotiz")
      || completedWithoutNoteText.includes("closing note"),
    "tickets_set_status close-note error should mention close_note or abschlussnotiz.",
  );
  log(`tickets_set_status missing close note: ${getContentText(completedWithoutNote)}`);

  const statusChanged = await client.callTool({
    name: "tickets_set_status",
    arguments: {
      external_ref: externalRef,
      status: "done",
      close_note: "Resolved during MCP helper-field smoke verification.",
    },
  }) as ToolCallResult;
  assertToolSuccess("tickets_set_status", statusChanged);
  log(`tickets_set_status: ${getContentText(statusChanged)}`);

  const finalRead = await client.callTool({
    name: "tickets_get",
    arguments: {
      external_ref: externalRef,
    },
  }) as ToolCallResult;
  assertHasModelFriendlyText("tickets_get final", finalRead);
  log(`tickets_get final: ${getContentText(finalRead)}`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const client = new Client({ name: "todos-mcp-smoke", version: "0.1.0" });

  if (args.transport === "stdio") {
    const transport = new StdioClientTransport({
      command: "node",
      args: ["dist/src/index.js"],
      cwd: process.cwd(),
      env: envStrings(process.env, {
        MCP_STDIO_ENABLED: "true",
        MCP_HTTP_ENABLED: "false",
      }),
      stderr: "pipe",
    });

    await client.connect(transport);
    log("connected: stdio");

    try {
      await runReadChecks(client);
      if (args.mode === "write") {
        await runWriteChecks(client);
      }
    } finally {
      await client.close();
    }

    return;
  }

  const httpServer = await startHttpServer();
  const transport = new StreamableHTTPClientTransport(httpServer.url, {
    requestInit: {
      headers: {
        Authorization: `Bearer ${httpServer.token}`,
      },
    },
  });

  try {
    await client.connect(transport);
    log(`connected: http ${httpServer.url.toString()}`);
    await runReadChecks(client);
    if (args.mode === "write") {
      await runWriteChecks(client);
    }
  } finally {
    await client.close();
    await httpServer.stop();
  }
}

void main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
