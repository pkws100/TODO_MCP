/**
 * Runs pre-deploy smoke checks for the Firmware Todos REST workflows used by the MCP server.
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadConfig } from "../src/config.js";
import { runDraftCreate, runDraftUpdate } from "../src/draft_guard.js";
import { assertSuccessfulResponse, formatIssues } from "../src/response_parser.js";
import { FirmwareRestClient } from "../src/rest_client.js";

type Mode = "read" | "write";

const SMOKE_PDF_BASE64 =
  "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCAyMDAgMjAwXSAvQ29udGVudHMgNCAwIFIgPj4KZW5kb2JqCjQgMCBvYmoKPDwgL0xlbmd0aCA0NCA+PgpzdHJlYW0KQlQKL0YxIDEyIFRmCjcyIDEyMCBUZAooU21va2UgUERGKSBUagpFVAplbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA1CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAxMCAwMDAwMCBuIAowMDAwMDAwMDYxIDAwMDAwIG4gCjAwMDAwMDAxMTggMDAwMDAgbiAKMDAwMDAwMDIxMyAwMDAwMCBuIAp0cmFpbGVyCjw8IC9Sb290IDEgMCBSIC9TaXplIDUgPj4Kc3RhcnR4cmVmCjMwOQolJUVPRgo=";

function parseMode(argv: readonly string[]): Mode {
  const index = argv.findIndex((argument) => argument === "--mode");
  const value = index >= 0 ? argv[index + 1] : undefined;

  if (value === "read" || value === "write") {
    return value;
  }

  return "read";
}

function log(message: string): void {
  process.stdout.write(`${message}\n`);
}

async function loadJsonFile(filePath: string): Promise<Record<string, unknown>> {
  const content = await readFile(filePath, "utf8");
  return JSON.parse(content) as Record<string, unknown>;
}

function uniqueExternalRef(prefix: string): string {
  return `${prefix}-${Date.now()}`;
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

function pickIdentifierFromTicketItemsData(data: unknown): Record<string, string | number> {
  const root = asRecord(data);
  const firstItem = asRecordArray(root?.items)[0];

  if (!firstItem) {
    throw new Error("Search smoke check returned no ticket items.");
  }

  if (firstItem.external_ref !== undefined && stringValue(firstItem.external_ref) !== null) {
    return { external_ref: stringValue(firstItem.external_ref) as string };
  }

  if (firstItem.id !== undefined && stringValue(firstItem.id) !== null) {
    return { id: Number(firstItem.id) };
  }

  if (firstItem.nr !== undefined && stringValue(firstItem.nr) !== null) {
    return { nr: Number(firstItem.nr) };
  }

  throw new Error("Search smoke check could not derive a ticket identifier.");
}

function readAttachmentId(data: unknown): number {
  const root = asRecord(data);
  const firstItem = asRecordArray(root?.items)[0];
  const id = firstItem?.attachment_id;

  if (typeof id !== "number") {
    throw new Error("Attachment smoke check could not derive attachment_id.");
  }

  return id;
}

function applyWriteSmokeOverrides(
  createPayload: Record<string, unknown>,
  updatePayload: Record<string, unknown>,
): number {
  const assigneeValue = process.env.SMOKE_HAUPTVERANTWORTLICHER;
  const assignee = assigneeValue ? Number(assigneeValue) : Number.NaN;

  if (!Number.isFinite(assignee)) {
    throw new Error(
      "Set SMOKE_HAUPTVERANTWORTLICHER before running write smoke checks because the target API requires hauptverantwortlicher.",
    );
  }

  if (createPayload.hauptverantwortlicher === undefined) {
    createPayload.hauptverantwortlicher = assignee;
  }

  if (updatePayload.hauptverantwortlicher === undefined) {
    updatePayload.hauptverantwortlicher = assignee;
  }

  return assignee;
}

function logWarnings(...warningGroups: Array<readonly { code: string | number | null; message: string }[]>): void {
  const warnings = warningGroups.flatMap((group) => [...group]);
  if (warnings.length > 0) {
    log(`warnings: ${formatIssues(warnings)}`);
  }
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

function parseDeadlineDate(record: Record<string, unknown>): Date | null {
  const candidate = stringValue(record.deadline) ?? stringValue(record.deadline_date) ?? stringValue(record.deadline_iso);
  if (!candidate) {
    return null;
  }

  const dateOnly = candidate.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? candidate;
  const match = dateOnly.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  const parsed = Date.parse(candidate);
  return Number.isNaN(parsed) ? null : new Date(parsed);
}

function isOpenStatus(value: unknown): boolean {
  const status = normalizeStatus(value);
  return status === "neu" || status === "in_bearbeitung" || status === "wartet";
}

async function runReadSmoke(client: FirmwareRestClient): Promise<void> {
  const health = await client.get("/todos/index");
  assertSuccessfulResponse(health, "Health smoke check failed.");
  log(`health: ${health.message}`);

  const listOpen = await client.get("/todos/list");
  assertSuccessfulResponse(listOpen, "Open ticket list smoke check failed.");
  log(`tickets_list default: ${listOpen.message}`);

  const listNeu = await client.get("/todos/list", { status: "neu", limit: 3 });
  assertSuccessfulResponse(listNeu, "Status list smoke check for neu failed.");
  log(`tickets_list neu: ${listNeu.message}`);

  const listInBearbeitung = await client.get("/todos/list", { status: "in_bearbeitung", limit: 3 });
  assertSuccessfulResponse(listInBearbeitung, "Status list smoke check for in_bearbeitung failed.");
  log(`tickets_list in_bearbeitung: ${listInBearbeitung.message}`);

  const listWartet = await client.get("/todos/list", { status: "wartet", limit: 3 });
  assertSuccessfulResponse(listWartet, "Status list smoke check for wartet failed.");
  log(`tickets_list wartet: ${listWartet.message}`);

  const todayWindowItems = asRecordArray(asRecord(listOpen.data)?.items).filter((item) => {
    if (!isOpenStatus(item.status_label ?? item.status)) {
      return false;
    }

    const deadline = parseDeadlineDate(item);
    if (!deadline) {
      return false;
    }

    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const latest = new Date(todayStart);
    latest.setDate(latest.getDate() + 3);
    const deadlineStart = new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate());

    return deadlineStart.getTime() <= latest.getTime();
  });
  log(`tickets_today source window: ${todayWindowItems.length} open tickets with deadline in the next 3 days or overdue.`);

  const dashboard = await client.get("/todos/dashboard");
  assertSuccessfulResponse(dashboard, "Dashboard smoke check failed.");
  log(`dashboard assignee source: ${dashboard.message}`);

  const identifier = pickIdentifierFromTicketItemsData(listOpen.data);

  const search = await client.get("/todos_mcp/search", { search: "ticket", limit: 3 });
  assertSuccessfulResponse(search, "Search smoke check failed.");
  log(`tickets_search: ${search.message}`);

  const details = await client.get("/todos/details", identifier);
  assertSuccessfulResponse(details, "Details smoke check failed.");
  log(`tickets_get: ${details.message}`);

  const analyze = await client.get("/todos_mcp/analyze", identifier);
  assertSuccessfulResponse(analyze, "Analyze smoke check failed.");
  log(`tickets_analyze: ${analyze.message}`);

  const activity = await client.get("/todos/activity", identifier);
  assertSuccessfulResponse(activity, "Activity smoke check failed.");
  log(`tickets_activity: ${activity.message}`);

  const attachments = await client.get("/todos/attachmentList", identifier);
  assertSuccessfulResponse(attachments, "Attachment list smoke check failed.");
  log(`attachments_list: ${attachments.message}`);

  const customers = await client.get("/todos/customerSearch", { search: "max", limit: 3 });
  assertSuccessfulResponse(customers, "Customer search smoke check failed.");
  log(`customers_search: ${customers.message}`);

  logWarnings(
    health.warnings,
    listOpen.warnings,
    listNeu.warnings,
    listInBearbeitung.warnings,
    listWartet.warnings,
    dashboard.warnings,
    search.warnings,
    details.warnings,
    analyze.warnings,
    activity.warnings,
    attachments.warnings,
    customers.warnings,
  );
}

async function runWriteSmoke(client: FirmwareRestClient): Promise<void> {
  if (process.env.SMOKE_ENABLE_WRITES !== "true") {
    throw new Error("Set SMOKE_ENABLE_WRITES=true before running write smoke checks.");
  }

  const createPath = resolve("tests", "payloads", "create_ticket.json");
  const updatePath = resolve("tests", "payloads", "update_ticket.json");

  const createPayload = await loadJsonFile(createPath);
  const updatePayload = await loadJsonFile(updatePath);
  const assignee = applyWriteSmokeOverrides(createPayload, updatePayload);
  const externalRef = uniqueExternalRef(String(createPayload.external_ref ?? "mcp-smoke"));

  createPayload.external_ref = externalRef;
  updatePayload.external_ref = externalRef;

  const draftCreate = await runDraftCreate(client, createPayload);
  assertSuccessfulResponse(draftCreate, "Draft create smoke check failed.");
  log(`draftCreate: ${draftCreate.message}`);

  const created = await client.post("/todos/create", createPayload);
  assertSuccessfulResponse(created, "Create smoke check failed.");
  log(`tickets_create: ${created.message}`);

  const rereadAfterCreate = await client.get("/todos/details", { external_ref: externalRef });
  assertSuccessfulResponse(rereadAfterCreate, "Create re-read smoke check failed.");
  log(`tickets_get after create: ${rereadAfterCreate.message}`);

  const upsertPayload = {
    ...createPayload,
    beschreibung1: "Upserted during the pre-deploy smoke check.",
  };
  const draftUpsert = await runDraftCreate(client, upsertPayload);
  assertSuccessfulResponse(draftUpsert, "Draft upsert smoke check failed.");
  log(`draftCreate for upsert: ${draftUpsert.message}`);

  const upserted = await client.post("/todos/upsert", upsertPayload);
  assertSuccessfulResponse(upserted, "Upsert smoke check failed.");
  log(`tickets_upsert: ${upserted.message}`);

  const rereadAfterUpsert = await client.get("/todos/details", { external_ref: externalRef });
  assertSuccessfulResponse(rereadAfterUpsert, "Upsert re-read smoke check failed.");
  log(`tickets_get after upsert: ${rereadAfterUpsert.message}`);

  const draftUpdate = await runDraftUpdate(client, updatePayload);
  assertSuccessfulResponse(draftUpdate, "Draft update smoke check failed.");
  log(`draftUpdate: ${draftUpdate.message}`);

  const updated = await client.post("/todos/update", updatePayload);
  assertSuccessfulResponse(updated, "Update smoke check failed.");
  log(`tickets_update: ${updated.message}`);

  const rereadAfterUpdate = await client.get("/todos/details", { external_ref: externalRef });
  assertSuccessfulResponse(rereadAfterUpdate, "Update re-read smoke check failed.");
  log(`tickets_get after update: ${rereadAfterUpdate.message}`);

  const assigned = await client.post("/todos/assign", {
    external_ref: externalRef,
    hauptverantwortlicher: assignee,
    beteiligte_ids: [assignee],
  });
  assertSuccessfulResponse(assigned, "Assign smoke check failed.");
  log(`tickets_assign: ${assigned.message}`);

  const commented = await client.post("/todos/addComment", {
    external_ref: externalRef,
    kommentar: `Pre-deploy smoke comment at ${new Date().toISOString()}.`,
  });
  assertSuccessfulResponse(commented, "Add comment smoke check failed.");
  log(`tickets_add_comment: ${commented.message}`);

  const uploaded = await client.post("/todos/attachmentUpload", {
    external_ref: externalRef,
    filename: "predeploy-smoke.pdf",
    mime_type: "application/pdf",
    content_base64: SMOKE_PDF_BASE64,
  });
  assertSuccessfulResponse(uploaded, "Attachment upload smoke check failed.");
  log(`attachments_upload: ${uploaded.message}`);

  const attachmentsAfterUpload = await client.get("/todos/attachmentList", {
    external_ref: externalRef,
  });
  assertSuccessfulResponse(attachmentsAfterUpload, "Attachment list after upload failed.");
  log(`attachments_list after upload: ${attachmentsAfterUpload.message}`);

  const attachmentId = readAttachmentId(attachmentsAfterUpload.data);

  const downloaded = await client.get("/todos/attachmentDownload", {
    external_ref: externalRef,
    attachment_id: attachmentId,
    mode: "base64",
  });
  assertSuccessfulResponse(downloaded, "Attachment download smoke check failed.");
  log(`attachments_download_base64: ${downloaded.message}`);

  const deleted = await client.post("/todos/attachmentDelete", {
    external_ref: externalRef,
    attachment_id: attachmentId,
  });
  assertSuccessfulResponse(deleted, "Attachment delete smoke check failed.");
  log(`attachments_delete: ${deleted.message}`);

  const attachmentsAfterDelete = await client.get("/todos/attachmentList", {
    external_ref: externalRef,
  });
  assertSuccessfulResponse(attachmentsAfterDelete, "Attachment list after delete failed.");
  log(`attachments_list after delete: ${attachmentsAfterDelete.message}`);

  const statusChanged = await client.post("/todos/setStatus", {
    external_ref: externalRef,
    status: "abgebrochen",
  });
  assertSuccessfulResponse(statusChanged, "Status smoke check failed.");
  log(`tickets_set_status: ${statusChanged.message}`);

  const finalReread = await client.get("/todos/details", { external_ref: externalRef });
  assertSuccessfulResponse(finalReread, "Final re-read smoke check failed.");
  log(`tickets_get after final status: ${finalReread.message}`);

  logWarnings(
    draftCreate.warnings,
    created.warnings,
    rereadAfterCreate.warnings,
    draftUpsert.warnings,
    upserted.warnings,
    rereadAfterUpsert.warnings,
    draftUpdate.warnings,
    updated.warnings,
    rereadAfterUpdate.warnings,
    assigned.warnings,
    commented.warnings,
    uploaded.warnings,
    attachmentsAfterUpload.warnings,
    downloaded.warnings,
    deleted.warnings,
    attachmentsAfterDelete.warnings,
    statusChanged.warnings,
    finalReread.warnings,
  );
}

async function main(): Promise<void> {
  const mode = parseMode(process.argv.slice(2));
  const config = loadConfig();
  const client = new FirmwareRestClient(config);

  log(`baseUrl: ${config.baseUrl}`);

  if (mode === "write") {
    await runWriteSmoke(client);
    return;
  }

  await runReadSmoke(client);
}

void main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
