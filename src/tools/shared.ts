/**
 * Shares schemas and execution helpers across all Todos MCP tool modules.
 */
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { z, type ZodType } from "zod";
import type { AssigneeDirectory, AssigneeResolution } from "../assignee_resolver.js";
import { runDraftCreate, runDraftUpdate } from "../draft_guard.js";
import {
  assertSuccessfulResponse,
  createErrorResult,
  createSuccessResult,
  FirmwareApiError,
} from "../response_parser.js";
import type { FirmwareRestClient } from "../rest_client.js";
import type {
  IdentifierInput,
  McpToolResult,
  ParsedFirmwareResponse,
  PrimitiveIdentifier,
  ToolResponsePayload,
} from "../types.js";
import { toResponseSnapshot } from "../response_parser.js";

export interface ToolContext {
  readonly client: FirmwareRestClient;
  readonly assignees: AssigneeDirectory;
}

const identifierValueSchema = z.union([z.string().min(1), z.number()]);
const payloadRecordSchema = z.record(z.string(), z.unknown());
const numericArraySchema = z.array(z.union([z.number().int().positive(), z.string().min(1)])).optional();

export const noInputShape = {};
export const noInputSchema = z.object(noInputShape);

export const searchInputShape = {
  search: z.string().min(1).optional(),
  limit: z.number().int().positive().max(100).optional(),
  payload: payloadRecordSchema.optional(),
};
export const searchInputSchema = z.object(searchInputShape).passthrough();

export const assigneesListInputShape = {
  search: z.string().min(1).optional(),
};
export const assigneesListInputSchema = z.object(assigneesListInputShape).passthrough();

export const listInputShape = {
  scope: z.enum(["open", "all"]).optional(),
  status: z.string().min(1).optional(),
  limit: z.number().int().positive().max(100).optional(),
  start: z.number().int().min(0).optional(),
  payload: payloadRecordSchema.optional(),
};
export const listInputSchema = z.object(listInputShape).passthrough();

export const ticketsTodayInputShape = {
  days_ahead: z.number().int().min(0).max(30).optional(),
  assignee_hint: z.string().min(1).optional(),
  owner_id: identifierValueSchema.optional(),
  limit: z.number().int().positive().max(100).optional(),
  start: z.number().int().min(0).optional(),
  payload: payloadRecordSchema.optional(),
};
export const ticketsTodayInputSchema = z.object(ticketsTodayInputShape).passthrough();

export const ticketsBacklogInputShape = {
  assignee_hint: z.string().min(1).optional(),
  owner_id: identifierValueSchema.optional(),
  limit: z.number().int().positive().max(100).optional(),
  start: z.number().int().min(0).optional(),
  payload: payloadRecordSchema.optional(),
};
export const ticketsBacklogInputSchema = z.object(ticketsBacklogInputShape).passthrough().superRefine((value, ctx) => {
  if (value.assignee_hint === undefined && value.owner_id === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide assignee_hint or owner_id for the backlog request.",
    });
  }

  if (value.owner_id !== undefined) {
    const parsedOwnerId = typeof value.owner_id === "number"
      ? value.owner_id
      : Number(value.owner_id);

    if (!Number.isFinite(parsedOwnerId) || parsedOwnerId <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "owner_id must be a positive numeric identifier.",
      });
    }
  }
});

export const ticketsNextInputShape = {
  after_days: z.number().int().min(0).max(30).optional(),
  assignee_hint: z.string().min(1).optional(),
  owner_id: identifierValueSchema.optional(),
  limit: z.number().int().positive().max(100).optional(),
  start: z.number().int().min(0).optional(),
  payload: payloadRecordSchema.optional(),
};
export const ticketsNextInputSchema = z.object(ticketsNextInputShape).passthrough();

export const identifierInputShape = {
  external_ref: identifierValueSchema.optional(),
  id: identifierValueSchema.optional(),
  nr: identifierValueSchema.optional(),
  payload: payloadRecordSchema.optional(),
};
export const identifierInputSchema = z.object(identifierInputShape).passthrough().superRefine((value, ctx) => {
  if (value.external_ref === undefined && value.id === undefined && value.nr === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide one identifier: external_ref, id or nr.",
    });
  }
});

export const ticketDetailsInputShape = {
  external_ref: identifierValueSchema.optional(),
  id: identifierValueSchema.optional(),
  nr: identifierValueSchema.optional(),
  full_description: z.boolean().optional(),
  full_text: z.boolean().optional(),
  full_note: z.boolean().optional(),
  payload: payloadRecordSchema.optional(),
};
export const ticketDetailsInputSchema = z.object(ticketDetailsInputShape).passthrough().superRefine((value, ctx) => {
  if (value.external_ref === undefined && value.id === undefined && value.nr === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide one identifier: external_ref, id or nr.",
    });
  }
});

export const createMutationInputShape = {
  external_ref: identifierValueSchema.optional(),
  id: identifierValueSchema.optional(),
  nr: identifierValueSchema.optional(),
  assignee_hint: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
  internal_note: z.string().min(1).optional(),
  deadline: z.string().min(1).optional(),
  customer_id: identifierValueSchema.optional(),
  status: z.string().min(1).optional(),
  payload: payloadRecordSchema.optional(),
};
export const createMutationInputSchema = z.object(createMutationInputShape).passthrough().superRefine((value, ctx) => {
  const helperKeys = ["title", "description", "note", "internal_note", "deadline", "customer_id", "status"];
  const body = buildMutationBody(value, ["assignee_hint", ...helperKeys]);
  const hasHelper = helperKeys.some((key) => value[key as keyof typeof value] !== undefined);
  if (Object.keys(body).length === 0 && !hasHelper) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide payload fields for the create request.",
    });
  }
});

export const updateMutationInputShape = {
  external_ref: identifierValueSchema.optional(),
  id: identifierValueSchema.optional(),
  nr: identifierValueSchema.optional(),
  assignee_hint: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
  internal_note: z.string().min(1).optional(),
  deadline: z.string().min(1).optional(),
  customer_id: identifierValueSchema.optional(),
  status: z.string().min(1).optional(),
  payload: payloadRecordSchema.optional(),
};
export const updateMutationInputSchema = z.object(updateMutationInputShape).passthrough().superRefine((value, ctx) => {
  if (value.external_ref === undefined && value.id === undefined && value.nr === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide one identifier: external_ref, id or nr.",
    });
  }

  const helperKeys = ["title", "description", "note", "internal_note", "deadline", "customer_id", "status"];
  const body = buildMutationBody(value, ["assignee_hint", ...helperKeys]);
  const hasHelper = helperKeys.some((key) => value[key as keyof typeof value] !== undefined);
  if (Object.keys(body).length === 0 && !hasHelper) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide payload fields for the update request.",
    });
  }
});

export const statusMutationInputShape = {
  external_ref: identifierValueSchema.optional(),
  id: identifierValueSchema.optional(),
  nr: identifierValueSchema.optional(),
  status: z.string().min(1).optional(),
  abschlussnotiz: z.string().min(1).optional(),
  close_note: z.string().min(1).optional(),
  completion_note: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
  payload: payloadRecordSchema.optional(),
};
export const statusMutationInputSchema = z.object(statusMutationInputShape).passthrough().superRefine((value, ctx) => {
  if (value.external_ref === undefined && value.id === undefined && value.nr === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide one identifier: external_ref, id or nr.",
    });
  }

  const body = buildMutationBody(value, ["status", "abschlussnotiz", "close_note", "completion_note", "note"]);
  const hasHelper = value.status !== undefined
    || value.abschlussnotiz !== undefined
    || value.close_note !== undefined
    || value.completion_note !== undefined
    || value.note !== undefined;
  if (Object.keys(body).length === 0 && !hasHelper) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide status fields for the status change request.",
    });
  }
});

export const assignMutationInputShape = {
  external_ref: identifierValueSchema.optional(),
  id: identifierValueSchema.optional(),
  nr: identifierValueSchema.optional(),
  assignee_hint: z.string().min(1).optional(),
  owner_id: identifierValueSchema.optional(),
  participant_ids: numericArraySchema,
  payload: payloadRecordSchema.optional(),
};
export const assignMutationInputSchema = z.object(assignMutationInputShape).passthrough().superRefine((value, ctx) => {
  if (value.external_ref === undefined && value.id === undefined && value.nr === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide one identifier: external_ref, id or nr.",
    });
  }

  const body = buildMutationBody(value, ["assignee_hint", "owner_id", "participant_ids"]);
  const hasHelper = value.assignee_hint !== undefined
    || value.owner_id !== undefined
    || value.participant_ids !== undefined;
  if (Object.keys(body).length === 0 && !hasHelper) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide assignment fields for the assign request.",
    });
  }
});

export const commentMutationInputShape = {
  external_ref: identifierValueSchema.optional(),
  id: identifierValueSchema.optional(),
  nr: identifierValueSchema.optional(),
  comment: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
  message: z.string().min(1).optional(),
  payload: payloadRecordSchema.optional(),
};
export const commentMutationInputSchema = z.object(commentMutationInputShape).passthrough().superRefine((value, ctx) => {
  if (value.external_ref === undefined && value.id === undefined && value.nr === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide one identifier: external_ref, id or nr.",
    });
  }

  const body = buildMutationBody(value, ["comment", "note", "message"]);
  const hasHelper = value.comment !== undefined || value.note !== undefined || value.message !== undefined;
  if (Object.keys(body).length === 0 && !hasHelper) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide comment fields for the comment request.",
    });
  }
});

export const attachmentUploadInputShape = {
  external_ref: identifierValueSchema.optional(),
  id: identifierValueSchema.optional(),
  nr: identifierValueSchema.optional(),
  filename: z.string().min(1).optional(),
  mime_type: z.string().min(1).optional(),
  content_base64: z.string().min(1).optional(),
  content: z.string().min(1).optional(),
  content_type: z.string().min(1).optional(),
  payload: payloadRecordSchema.optional(),
};
export const attachmentUploadInputSchema = z.object(attachmentUploadInputShape).passthrough().superRefine((value, ctx) => {
  if (value.external_ref === undefined && value.id === undefined && value.nr === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide one ticket identifier: external_ref, id or nr.",
    });
  }

  const body = buildMutationBody(value, ["filename", "mime_type", "content_base64", "content", "content_type"]);
  const hasHelper = value.filename !== undefined
    || value.mime_type !== undefined
    || value.content_base64 !== undefined
    || value.content !== undefined
    || value.content_type !== undefined;
  if (Object.keys(body).length === 0 && !hasHelper) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide attachment upload fields.",
    });
  }
});

export const attachmentActionInputShape = {
  external_ref: identifierValueSchema.optional(),
  id: identifierValueSchema.optional(),
  nr: identifierValueSchema.optional(),
  attachment_id: identifierValueSchema.optional(),
  payload: payloadRecordSchema.optional(),
};
export const attachmentActionInputSchema = z.object(attachmentActionInputShape).passthrough().superRefine((value, ctx) => {
  if (value.external_ref === undefined && value.id === undefined && value.nr === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide one identifier: external_ref, id or nr.",
    });
  }

  const body = buildMutationBody(value, ["attachment_id"]);
  if (body.attachment_id === undefined && value.attachment_id === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide attachment_id.",
    });
  }
});

export async function withParsedInput<TSchema extends ZodType>(
  toolName: string,
  schema: TSchema,
  input: unknown,
  handler: (parsedInput: z.infer<TSchema>) => Promise<McpToolResult<ToolResponsePayload>>,
): Promise<McpToolResult<ToolResponsePayload>> {
  const parsed = schema.safeParse(input);

  if (!parsed.success) {
    return createErrorResult(
      new FirmwareApiError(`Invalid input for ${toolName}.`, {
        ok: false,
        code: null,
        message: `Invalid input for ${toolName}.`,
        warnings: [],
        errors: parsed.error.issues.map((issue) => ({
          code: issue.code,
          message: `${issue.path.join(".") || "input"}: ${issue.message}`,
        })),
        data: null,
        meta: null,
      }),
      `Invalid input for ${toolName}.`,
    );
  }

  try {
    return await handler(parsed.data);
  } catch (error) {
    return createErrorResult(error, `${toolName} failed.`);
  }
}

export function extractIdentifier(input: Record<string, unknown>): IdentifierInput | null {
  const identifier: IdentifierInput = {};

  if (input.external_ref !== undefined) {
    identifier.external_ref = input.external_ref as PrimitiveIdentifier;
  }

  if (input.id !== undefined) {
    identifier.id = input.id as PrimitiveIdentifier;
  }

  if (input.nr !== undefined) {
    identifier.nr = input.nr as PrimitiveIdentifier;
  }

  return Object.keys(identifier).length > 0 ? identifier : null;
}

function normalizeObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}

function mergeExtraTopLevelFields(
  input: Record<string, unknown>,
  knownKeys: readonly string[],
): Record<string, unknown> {
  const extras: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(input)) {
    if (knownKeys.includes(key) || value === undefined) {
      continue;
    }

    extras[key] = value;
  }

  return extras;
}

export function buildMutationBody(
  input: Record<string, unknown>,
  extraKnownKeys: readonly string[] = [],
): Record<string, unknown> {
  const identifier = extractIdentifier(input) ?? {};
  return {
    ...normalizeObject(input.payload),
    ...mergeExtraTopLevelFields(input, ["external_ref", "id", "nr", "payload", ...extraKnownKeys]),
    ...identifier,
  };
}

export function buildQuery(
  input: Record<string, unknown>,
  extraKnownKeys: readonly string[] = [],
): Record<string, unknown> {
  return {
    ...normalizeObject(input.payload),
    ...mergeExtraTopLevelFields(input, ["payload", ...extraKnownKeys]),
  };
}

const STATUS_ALIASES = new Map<string, string>([
  ["neu", "neu"],
  ["new", "neu"],
  ["in bearbeitung", "in_bearbeitung"],
  ["in_bearbeitung", "in_bearbeitung"],
  ["in progress", "in_bearbeitung"],
  ["wartet", "wartet"],
  ["waiting", "wartet"],
  ["abgebrochen", "abgebrochen"],
  ["cancelled", "abgebrochen"],
  ["canceled", "abgebrochen"],
  ["erledigt", "erledigt"],
  ["done", "erledigt"],
  ["completed", "erledigt"],
]);

const CLOSING_STATUSES = new Set(["erledigt"]);
const OPEN_WRITE_STATUS_ALIASES = new Set(["open", "offen", "active", "opened"]);

function deleteKeys(record: Record<string, unknown>, keys: readonly string[]): void {
  for (const key of keys) {
    delete record[key];
  }
}

function firstNonEmptyString(...values: unknown[]): string | null {
  for (const value of values) {
    const parsed = stringValue(value);
    if (parsed !== null) {
      return parsed;
    }
  }

  return null;
}

function firstPositiveNumber(...values: unknown[]): number | null {
  for (const value of values) {
    const parsed = numberValue(value);
    if (parsed !== null && parsed > 0) {
      return parsed;
    }
  }

  return null;
}

function parseNumericArray(value: unknown): number[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const items = value
    .map((entry) => numberValue(entry))
    .filter((entry): entry is number => entry !== null && entry > 0);

  return items.length > 0 ? items : [];
}

function invalidInputError(
  message: string,
  details: string,
  data?: Record<string, unknown>,
): FirmwareApiError {
  return new FirmwareApiError(message, {
    ok: false,
    code: "INVALID_TOOL_INPUT",
    message,
    warnings: [],
    errors: [
      {
        code: "INVALID_TOOL_INPUT",
        message: details,
      },
    ],
    data: data ?? null,
    meta: null,
  });
}

function parseStatusValue(raw: unknown): { text: string; normalized: string } | null {
  const text = stringValue(raw);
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

  if (normalized.length === 0) {
    return null;
  }

  return { text, normalized };
}

function normalizeTicketWriteStatusValue(raw: unknown): string | null {
  const parsed = parseStatusValue(raw);
  if (parsed === null) {
    return null;
  }

  if (OPEN_WRITE_STATUS_ALIASES.has(parsed.normalized)) {
    return "neu";
  }

  return STATUS_ALIASES.get(parsed.normalized) ?? parsed.text;
}

function normalizeStatusValue(raw: unknown): string | null {
  const parsed = parseStatusValue(raw);
  if (parsed === null) {
    return null;
  }

  if (OPEN_WRITE_STATUS_ALIASES.has(parsed.normalized)) {
    throw invalidInputError(
      "The provided status is ambiguous.",
      "Use one of: neu/new, in_bearbeitung/in progress, wartet/waiting, abgebrochen/cancelled, erledigt/done/completed. open/offen/active/opened are only accepted for tickets_create, tickets_upsert and tickets_update, where they map to neu.",
      { status: parsed.text },
    );
  }

  return STATUS_ALIASES.get(parsed.normalized) ?? parsed.text;
}

function requiresClosingNote(status: unknown): boolean {
  const normalized = normalizeStatusValue(status);
  return normalized !== null && CLOSING_STATUSES.has(normalized);
}

function normalizeTicketWriteBody(input: Record<string, unknown>): Record<string, unknown> {
  const body = buildMutationBody(
    input,
    ["assignee_hint", "title", "description", "note", "internal_note", "deadline", "customer_id", "status"],
  );

  const title = firstNonEmptyString(input.title, body.title);
  const description = firstNonEmptyString(input.description, body.description);
  const note = firstNonEmptyString(input.note, input.internal_note, body.note, body.internal_note);
  const deadline = firstNonEmptyString(input.deadline, body.deadline);
  const customerId = firstPositiveNumber(input.customer_id, body.customer_id);
  const status = firstNonEmptyString(input.status, body.status);

  if (body.title === undefined && title !== null) {
    body.title = title;
  }

  if (body.beschreibung1 === undefined) {
    if (description !== null) {
      body.beschreibung1 = description;
    } else if (title !== null) {
      body.beschreibung1 = title;
    }
  }

  if (body.notizen1 === undefined && note !== null) {
    body.notizen1 = note;
  }

  if (body.deadline === undefined && deadline !== null) {
    body.deadline = deadline;
  }

  if (body.kunde_adress_id === undefined && customerId !== null) {
    body.kunde_adress_id = customerId;
  }

  if (status !== null) {
    body.status = normalizeTicketWriteStatusValue(status);
  }

  deleteKeys(body, ["description", "note", "internal_note", "customer_id"]);
  return body;
}

function normalizeStatusMutationBody(input: Record<string, unknown>): Record<string, unknown> {
  const body = buildMutationBody(
    input,
    ["status", "abschlussnotiz", "close_note", "completion_note", "note"],
  );
  const status = firstNonEmptyString(input.status, body.status);
  const closeNote = firstNonEmptyString(
    input.abschlussnotiz,
    input.close_note,
    input.completion_note,
    input.note,
    body.abschlussnotiz,
    body.close_note,
    body.completion_note,
    body.note,
  );

  if (body.status === undefined && status !== null) {
    body.status = normalizeStatusValue(status);
  } else if (body.status !== undefined) {
    body.status = normalizeStatusValue(body.status);
  }

  if (body.abschlussnotiz === undefined && closeNote !== null) {
    body.abschlussnotiz = closeNote;
  }

  deleteKeys(body, ["close_note", "completion_note", "note"]);

  if (requiresClosingNote(body.status) && stringValue(body.abschlussnotiz) === null) {
    throw invalidInputError(
      "A closing note is required when setting a ticket to erledigt. Provide abschlussnotiz or close_note.",
      "Provide abschlussnotiz directly or use close_note / completion_note.",
      { status: body.status ?? null },
    );
  }

  return body;
}

function normalizeAssignMutationBody(input: Record<string, unknown>): Record<string, unknown> {
  const body = buildMutationBody(input, ["assignee_hint", "owner_id", "participant_ids"]);
  const ownerId = firstPositiveNumber(input.owner_id, body.owner_id);
  const participantIds = parseNumericArray(input.participant_ids) ?? parseNumericArray(body.participant_ids);

  if (body.hauptverantwortlicher === undefined && ownerId !== null) {
    body.hauptverantwortlicher = ownerId;
  }

  if (body.beteiligte_ids === undefined && participantIds !== null) {
    body.beteiligte_ids = participantIds;
  }

  deleteKeys(body, ["owner_id", "participant_ids"]);
  return body;
}

function normalizeCommentMutationBody(input: Record<string, unknown>): Record<string, unknown> {
  const body = buildMutationBody(input, ["comment", "note", "message"]);
  const comment = firstNonEmptyString(input.comment, input.note, input.message, body.comment, body.note, body.message);

  if (body.kommentar === undefined && comment !== null) {
    body.kommentar = comment;
  }

  deleteKeys(body, ["comment", "note", "message"]);

  if (stringValue(body.kommentar) === null) {
    throw invalidInputError(
      "A comment is required for tickets_add_comment. Provide kommentar, comment, note or message.",
      "Provide kommentar directly or use comment / note / message.",
    );
  }

  return body;
}

function normalizeAttachmentUploadBody(input: Record<string, unknown>): Record<string, unknown> {
  const body = buildMutationBody(input, ["filename", "mime_type", "content_base64", "content", "content_type"]);
  const filename = firstNonEmptyString(input.filename, body.filename);
  const mimeType = firstNonEmptyString(input.mime_type, input.content_type, body.mime_type, body.content_type);
  const contentBase64 = firstNonEmptyString(input.content_base64, input.content, body.content_base64, body.content);

  if (body.filename === undefined && filename !== null) {
    body.filename = filename;
  }

  if (body.mime_type === undefined && mimeType !== null) {
    body.mime_type = mimeType;
  }

  if (body.content_base64 === undefined && contentBase64 !== null) {
    body.content_base64 = contentBase64;
  }

  deleteKeys(body, ["content", "content_type"]);

  if (stringValue(body.filename) === null || stringValue(body.mime_type) === null || stringValue(body.content_base64) === null) {
    throw invalidInputError(
      "Attachment uploads require filename, mime_type and content_base64. You can also use content_type plus content.",
      "Provide filename + mime_type + content_base64, or use filename + content_type + content.",
    );
  }

  return body;
}

function normalizeAttachmentActionBody(input: Record<string, unknown>): Record<string, unknown> {
  const body = buildMutationBody(input, ["attachment_id"]);
  const attachmentId = firstPositiveNumber(input.attachment_id, body.attachment_id);

  if (body.attachment_id === undefined && attachmentId !== null) {
    body.attachment_id = attachmentId;
  }

  if (body.attachment_id === undefined) {
    throw invalidInputError(
      "attachment_id is required for attachment actions.",
      "Provide attachment_id directly or inside payload.",
    );
  }

  return body;
}

export async function buildAssigneeAwareMutationBody(
  context: ToolContext,
  input: Record<string, unknown>,
  options: {
    readonly required: boolean;
    readonly ensureExternalRef?: boolean;
  },
): Promise<{ body: Record<string, unknown>; resolution: AssigneeResolution | null; generatedExternalRef: string | null }> {
  const assigneeHint = typeof input.assignee_hint === "string" && input.assignee_hint.trim().length > 0
    ? input.assignee_hint.trim()
    : null;
  const body = normalizeTicketWriteBody(input);
  const generatedExternalRef = options.ensureExternalRef === true && stringValue(body.external_ref) === null
    ? buildGeneratedExternalRef()
    : null;

  if (generatedExternalRef !== null) {
    body.external_ref = generatedExternalRef;
  }

  if (!options.required && assigneeHint === null) {
    return { body, resolution: null, generatedExternalRef };
  }

  const resolved = await context.assignees.resolveBody(body, assigneeHint);
  return {
    ...resolved,
    generatedExternalRef,
  };
}

export function buildStatusMutationBody(input: Record<string, unknown>): Record<string, unknown> {
  return normalizeStatusMutationBody(input);
}

export async function buildAssignMutationBody(
  context: ToolContext,
  input: Record<string, unknown>,
): Promise<{ body: Record<string, unknown>; resolution: AssigneeResolution | null }> {
  const assigneeHint = typeof input.assignee_hint === "string" && input.assignee_hint.trim().length > 0
    ? input.assignee_hint.trim()
    : null;
  const body = normalizeAssignMutationBody(input);

  if (assigneeHint === null) {
    return { body, resolution: null };
  }

  return context.assignees.resolveBody(body, assigneeHint);
}

export function buildCommentMutationBody(input: Record<string, unknown>): Record<string, unknown> {
  return normalizeCommentMutationBody(input);
}

export function buildAttachmentUploadBody(input: Record<string, unknown>): Record<string, unknown> {
  return normalizeAttachmentUploadBody(input);
}

export function buildAttachmentActionBody(input: Record<string, unknown>): Record<string, unknown> {
  return normalizeAttachmentActionBody(input);
}

function findIdentifierInUnknown(value: unknown, depth = 0): IdentifierInput | null {
  if (depth > 4 || value === null || value === undefined) {
    return null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findIdentifierInUnknown(item, depth + 1);
      if (found) {
        return found;
      }
    }

    return null;
  }

  if (typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  const direct = extractIdentifier(record);
  if (direct) {
    return direct;
  }

  for (const nested of Object.values(record)) {
    const found = findIdentifierInUnknown(nested, depth + 1);
    if (found) {
      return found;
    }
  }

  return null;
}

function chooseIdentifier(...sources: unknown[]): IdentifierInput | null {
  for (const source of sources) {
    const found = findIdentifierInUnknown(source);
    if (found?.external_ref !== undefined) {
      return { external_ref: found.external_ref };
    }

    if (found?.id !== undefined) {
      return { id: found.id };
    }

    if (found?.nr !== undefined) {
      return { nr: found.nr };
    }
  }

  return null;
}

function mergeWarnings(...responses: ParsedFirmwareResponse[]): ParsedFirmwareResponse["warnings"] {
  return responses.flatMap((response) => response.warnings);
}

function requestSummary(
  method: "GET" | "POST",
  path: string,
  identifier?: IdentifierInput | null,
): ToolResponsePayload["request"] {
  return {
    method,
    path,
    identifier: identifier ?? null,
  };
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

function limitText(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

function decodeBasicHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&ouml;/gi, "ö")
    .replace(/&Ouml;/gi, "Ö")
    .replace(/&auml;/gi, "ä")
    .replace(/&Auml;/gi, "Ä")
    .replace(/&uuml;/gi, "ü")
    .replace(/&Uuml;/gi, "Ü")
    .replace(/&szlig;/gi, "ß");
}

function htmlToPlainText(value: unknown): string | null {
  const text = stringValue(value);
  if (text === null) {
    return null;
  }

  const normalized = decodeBasicHtmlEntities(text)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/\r/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  return normalized.length > 0 ? normalized : null;
}

function readCount(record: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = numberValue(record[key]);
    if (value !== null) {
      return value;
    }
  }

  return null;
}

function resolveTicketRecord(data: unknown): Record<string, unknown> | null {
  const root = asRecord(data);
  const details = asRecord(root?.details);

  return asRecord(root?.ticket) ?? asRecord(details?.ticket);
}

function resolveActivityRecords(data: unknown): Record<string, unknown>[] {
  const root = asRecord(data);
  const details = asRecord(root?.details);
  const rootActivity = asRecordArray(root?.activity);

  return rootActivity.length > 0 ? rootActivity : asRecordArray(details?.activity);
}

function resolveAttachmentRecords(data: unknown): Record<string, unknown>[] {
  const root = asRecord(data);
  const details = asRecord(root?.details);

  return asRecordArray(root?.attachments)
    .concat(asRecordArray(root?.items))
    .concat(asRecordArray(details?.attachments));
}

function summarizeTicketIdentifier(ticket: Record<string, unknown>): string {
  const nr = stringValue(ticket.nr);
  const id = stringValue(ticket.id);
  const externalRef = stringValue(ticket.external_ref);
  const parts = [
    nr ? `#${nr}` : null,
    id ? `id ${id}` : null,
    externalRef ? `external_ref ${externalRef}` : null,
  ].filter((value): value is string => value !== null);

  return parts.length > 0 ? parts.join(", ") : "ticket without identifier";
}

function summarizeTicketCore(ticket: Record<string, unknown>): string {
  const title = stringValue(ticket.beschreibung1) ?? stringValue(ticket.title) ?? "Ohne Titel";
  const status = stringValue(ticket.status_label) ?? stringValue(ticket.status);
  const assignee = stringValue(ticket.hauptverantwortlicher_label);
  const deadline = stringValue(ticket.deadline_label) ?? stringValue(ticket.deadline);

  const details = [
    status ? `Status ${status}` : null,
    assignee ? `Verantwortlich ${assignee}` : null,
    deadline ? `Faellig ${deadline}` : null,
  ].filter((value): value is string => value !== null);

  return `${summarizeTicketIdentifier(ticket)} | ${limitText(title, 80)}${details.length > 0 ? ` | ${details.join(" | ")}` : ""}`;
}

function summarizeTicketSearchResult(
  response: ParsedFirmwareResponse,
  query: Record<string, unknown>,
): string | null {
  const root = asRecord(response.data);
  const items = asRecordArray(root?.items);
  const total = readCount(root ?? {}, "recordsFiltered", "count") ?? items.length;
  const search = stringValue(root?.query) ?? stringValue(query.search);

  if (items.length === 0) {
    return search
      ? `tickets_search: Keine Treffer fuer "${search}".`
      : "tickets_search: Keine Tickets gefunden.";
  }

  const preview = items
    .slice(0, 3)
    .map((item) => summarizeTicketCore(item))
    .join("; ");

  return [
    search ? `tickets_search fuer "${search}": ${total} Treffer.` : `tickets_search: ${total} Treffer.`,
    `Top-Ergebnisse: ${preview}.`,
  ].join(" ");
}

function summarizeTicketListResult(
  response: ParsedFirmwareResponse,
  query: Record<string, unknown>,
): string | null {
  const root = asRecord(response.data);
  const items = asRecordArray(root?.items);
  const total = readCount(root ?? {}, "recordsFiltered", "count", "recordsTotal") ?? items.length;
  const scope = stringValue(query.scope) ?? stringValue(root?.scope);
  const status = stringValue(query.status) ?? stringValue(root?.status);

  if (items.length === 0) {
    return status
      ? `tickets_list mit Status "${status}": Keine Tickets gefunden.`
      : scope === "all"
        ? "tickets_list mit scope \"all\": Keine Tickets gefunden."
        : "tickets_list: Keine offenen Tickets gefunden.";
  }

  const preview = items
    .slice(0, 3)
    .map((item) => summarizeTicketCore(item))
    .join("; ");

  return [
    status
      ? `tickets_list mit Status "${status}": ${total} Tickets.`
      : scope === "all"
        ? `tickets_list mit scope "all": ${total} Tickets aus allen Status.`
        : `tickets_list: ${total} offene Tickets.`,
    `Top-Tickets: ${preview}.`,
  ].join(" ");
}

function summarizeTicketDetailsResult(response: ParsedFirmwareResponse): string | null {
  return summarizeTicketDetailsResultWithQuery(response, {});
}

function summarizeTicketDetailsResultWithQuery(
  response: ParsedFirmwareResponse,
  query: Record<string, unknown>,
): string | null {
  const ticket = resolveTicketRecord(response.data);
  if (!ticket) {
    return null;
  }

  const attachmentCount = resolveAttachmentRecords(response.data).length
    || readCount(ticket, "attachment_count")
    || readCount(asRecord(ticket.attachment_summary) ?? {}, "count")
    || 0;
  const activityCount = resolveActivityRecords(response.data).length;
  const noteText = htmlToPlainText(ticket.notizen1);
  const includeFullDescription = query.full_description === true
    || query.full_text === true
    || query.full_note === true;

  const extras = [
    noteText
      ? `Notiz ${includeFullDescription ? noteText : limitText(noteText, 180)}${includeFullDescription ? "" : ""}`
      : null,
    attachmentCount > 0 ? `Anhaenge ${attachmentCount}` : "Anhaenge 0",
    activityCount > 0 ? `Aktivitaeten ${activityCount}` : null,
  ].filter((value): value is string => value !== null);

  return `tickets_get: ${summarizeTicketCore(ticket)}${extras.length > 0 ? ` | ${extras.join(" | ")}` : ""}.`;
}

function summarizeTicketActivityResult(response: ParsedFirmwareResponse): string | null {
  const ticket = resolveTicketRecord(response.data);
  const activity = resolveActivityRecords(response.data);

  if (!ticket && activity.length === 0) {
    return null;
  }

  const latest = activity
    .slice(-3)
    .reverse()
    .map((entry) => {
      const label = stringValue(entry.art_label) ?? stringValue(entry.art) ?? "Aktivitaet";
      const description = stringValue(entry.beschreibung1) ?? stringValue(entry.notizen1) ?? "Ohne Details";
      const timestamp = stringValue(entry.erstellt_am_label) ?? stringValue(entry.erstellt_am);
      return `${label}: ${limitText(description, 60)}${timestamp ? ` (${timestamp})` : ""}`;
    })
    .join("; ");

  return [
    `tickets_activity: ${ticket ? summarizeTicketIdentifier(ticket) : "Ticket identifiziert"}.`,
    `Ereignisse ${activity.length}.`,
    latest.length > 0 ? `Neueste Eintraege: ${latest}.` : null,
  ].filter((value): value is string => value !== null).join(" ");
}

function summarizeTicketAnalyzeResult(response: ParsedFirmwareResponse): string | null {
  const root = asRecord(response.data);
  const details = asRecord(root?.details);
  const analysis = asRecord(root?.analysis);
  const ticket = asRecord(details?.ticket);

  if (!ticket && !analysis) {
    return null;
  }

  const suggestedActions = Array.isArray(analysis?.suggested_actions)
    ? analysis?.suggested_actions
      .map((entry) => stringValue(entry))
      .filter((entry): entry is string => entry !== null)
    : [];

  return [
    `tickets_analyze: ${ticket ? summarizeTicketCore(ticket) : "Analyse geladen"}.`,
    analysis ? `Bearbeitbar ${analysis.editable === true ? "ja" : "nein"}, Anhaenge ${numberValue(analysis.attachment_count) ?? 0}, Aktivitaeten ${numberValue(analysis.activity_count) ?? 0}.` : null,
    suggestedActions.length > 0 ? `Empfohlene Aktionen: ${suggestedActions.join(", ")}.` : null,
  ].filter((value): value is string => value !== null).join(" ");
}

function summarizeCustomerSearchResult(
  response: ParsedFirmwareResponse,
  query: Record<string, unknown>,
): string | null {
  const root = asRecord(response.data);
  const items = asRecordArray(root?.items);
  const search = stringValue(query.search);

  if (items.length === 0) {
    return search
      ? `customers_search: Keine Treffer fuer "${search}".`
      : "customers_search: Keine Kunden gefunden.";
  }

  const preview = items
    .slice(0, 3)
    .map((item) => {
      const nr = stringValue(item.nr);
      const nameParts = [
        stringValue(item.firma),
        stringValue(item.vorname),
        stringValue(item.name),
      ].filter((value): value is string => value !== null);
      return `${nr ? `#${nr}` : "ohne Nr"} ${nameParts.join(" ").trim() || "Unbenannter Kunde"}`;
    })
    .join("; ");

  return [
    search ? `customers_search fuer "${search}": ${items.length} Treffer.` : `customers_search: ${items.length} Treffer.`,
    `Top-Ergebnisse: ${preview}.`,
  ].join(" ");
}

function summarizeAttachmentListResult(response: ParsedFirmwareResponse): string | null {
  const root = asRecord(response.data);
  const items = asRecordArray(root?.items);
  const count = readCount(root ?? {}, "count", "summary_count") ?? items.length;
  const ticketId = stringValue(root?.todo_id) ?? stringValue(root?.id);

  if (count === 0) {
    return `attachments_list: Keine Anhaenge${ticketId ? ` fuer Ticket ${ticketId}` : ""}.`;
  }

  const preview = items
    .slice(0, 3)
    .map((item) => {
      const name = stringValue(item.original_name) ?? stringValue(item.filename) ?? stringValue(item.name) ?? "Unbenannter Anhang";
      const size = stringValue(item.size_text) ?? stringValue(item.bytes) ?? stringValue(item.size);
      return size ? `${name} (${size})` : name;
    })
    .join("; ");

  return `attachments_list: ${count} Anhaenge${ticketId ? ` fuer Ticket ${ticketId}` : ""}. ${preview.length > 0 ? `Top-Anhaenge: ${preview}.` : ""}`;
}

function summarizeHealthResult(response: ParsedFirmwareResponse): string | null {
  const root = asRecord(response.data);
  if (!root) {
    return null;
  }

  const endpoints = Object.keys(root);
  if (endpoints.length === 0) {
    return "health: Firmware Todos API erreichbar.";
  }

  const preview = endpoints.slice(0, 8).join(", ");
  return `health: Firmware Todos API erreichbar. ${endpoints.length} Endpunkte sichtbar: ${preview}${endpoints.length > 8 ? ", ..." : ""}.`;
}

function buildReadResponseText(
  operation: string,
  response: ParsedFirmwareResponse,
  query: Record<string, unknown>,
): string | null {
  switch (operation) {
    case "health":
      return summarizeHealthResult(response);
    case "tickets_list":
      return summarizeTicketListResult(response, query);
    case "tickets_search":
      return summarizeTicketSearchResult(response, query);
    case "tickets_get":
      return summarizeTicketDetailsResultWithQuery(response, query);
    case "tickets_activity":
      return summarizeTicketActivityResult(response);
    case "tickets_analyze":
      return summarizeTicketAnalyzeResult(response);
    case "customers_search":
      return summarizeCustomerSearchResult(response, query);
    case "attachments_list":
      return summarizeAttachmentListResult(response);
    default:
      return null;
  }
}

export async function executeReadTool(
  context: ToolContext,
  operation: string,
  endpoint: string,
  query: Record<string, unknown>,
): Promise<McpToolResult<ToolResponsePayload>> {
  try {
    const response = await context.client.get(endpoint, query);
    assertSuccessfulResponse(response, `${operation} failed.`);

    const responseText = buildReadResponseText(operation, response, query);

    return createSuccessResult(
      {
        ...toResponseSnapshot(response),
        request: requestSummary("GET", endpoint, chooseIdentifier(query)),
      },
      `${operation} completed.`,
      responseText ?? undefined,
    );
  } catch (error) {
    return createErrorResult(error, `${operation} failed.`);
  }
}

export async function executeMutationTool(
  context: ToolContext,
  params: {
    readonly operation: string;
    readonly endpoint: string;
    readonly body: Record<string, unknown>;
    readonly draftMode?: "create" | "update";
    readonly assigneeResolution?: AssigneeResolution | null;
    readonly generatedExternalRef?: string | null;
  },
): Promise<McpToolResult<ToolResponsePayload>> {
  try {
    const draftResponse = params.draftMode === "create"
      ? await runDraftCreate(context.client, params.body)
      : params.draftMode === "update"
        ? await runDraftUpdate(context.client, params.body)
        : null;

    const mutationResponse = await context.client.post(params.endpoint, params.body);
    assertSuccessfulResponse(mutationResponse, `${params.operation} failed.`);

    const identifier = chooseIdentifier(
      params.body,
      draftResponse?.data,
      mutationResponse.data,
      draftResponse?.raw,
      mutationResponse.raw,
    );
    const validationIdentifier = chooseValidationIdentifier(identifier, params.body, params.operation);

    if (!identifier) {
      throw new FirmwareApiError("Unable to determine a ticket identifier for post-mutation validation.", {
        ok: false,
        code: mutationResponse.code,
        message: "Unable to determine a ticket identifier for post-mutation validation.",
        warnings: mergeWarnings(...(draftResponse ? [draftResponse, mutationResponse] : [mutationResponse])),
        errors: [
          {
            code: null,
            message: "Provide external_ref, id or nr in the request or ensure the API returns one of them.",
          },
        ],
        data: mutationResponse.data,
        meta: mutationResponse.meta,
        draft: draftResponse ? toResponseSnapshot(draftResponse) : undefined,
        mutation: toResponseSnapshot(mutationResponse),
        generated_external_ref: params.generatedExternalRef ?? null,
        request: requestSummary("POST", params.endpoint, null),
      });
    }

    const { response: validationResponse, retriesUsed } = await runPostMutationValidation(
      context.client,
      validationIdentifier,
      params.operation,
    );

    try {
      assertSuccessfulResponse(validationResponse, "Post-mutation ticket validation failed.");
    } catch (error) {
      throw enrichMutationError(error, {
        generatedExternalRef: params.generatedExternalRef ?? null,
        validationRetriesUsed: retriesUsed,
        requestPath: params.endpoint,
        requestIdentifier: validationIdentifier,
      });
    }

    const validationRetryWarnings = retriesUsed > 0
      ? [
        {
          code: "VALIDATION_RETRY",
          message: `Post-mutation validation retried ${retriesUsed} time(s) before the ticket became readable.`,
        },
      ]
      : [];

    return createSuccessResult(
      {
        ok: true,
        code: mutationResponse.code ?? validationResponse.code,
        message: mutationResponse.message || validationResponse.message || `${params.operation} completed.`,
        warnings: mergeWarnings(...(draftResponse
          ? [draftResponse, mutationResponse, validationResponse]
          : [mutationResponse, validationResponse])).concat(validationRetryWarnings),
        errors: [],
        data: validationResponse.data ?? mutationResponse.data,
        meta: {
          ...(validationResponse.meta ?? {}),
          ...(mutationResponse.meta ?? {}),
          validation_retries_used: retriesUsed,
        },
        draft: draftResponse ? toResponseSnapshot(draftResponse) : undefined,
        mutation: toResponseSnapshot(mutationResponse),
        validation: toResponseSnapshot(validationResponse),
        ticket: validationResponse.data,
        assignee_resolution: params.assigneeResolution ?? null,
        generated_external_ref: params.generatedExternalRef ?? null,
        validation_retries_used: retriesUsed,
        request: requestSummary("POST", params.endpoint, validationIdentifier),
      },
      `${params.operation} completed.`,
    );
  } catch (error) {
    return createErrorResult(error, `${params.operation} failed.`);
  }
}

function buildGeneratedExternalRef(): string {
  return `mcp-create-${Date.now()}-${randomUUID().slice(0, 8)}`;
}

function chooseValidationIdentifier(
  identifier: IdentifierInput | null,
  body: Record<string, unknown>,
  operation: string,
): IdentifierInput | null {
  if (operation === "tickets_create") {
    const externalRef = stringValue(body.external_ref);
    if (externalRef !== null) {
      return { external_ref: externalRef };
    }
  }

  return identifier;
}

function shouldRetryValidation(response: ParsedFirmwareResponse, identifier: IdentifierInput | null, operation: string): boolean {
  if (operation !== "tickets_create" || identifier?.external_ref === undefined) {
    return false;
  }

  const messages = [
    response.message,
    ...response.errors.map((issue) => issue.message),
  ].join(" ").toLowerCase();

  return messages.includes("ticket wurde nicht gefunden")
    || messages.includes("kein ticket")
    || messages.includes("not found")
    || messages.includes("uebergebenen identifikatoren");
}

async function runPostMutationValidation(
  client: FirmwareRestClient,
  identifier: IdentifierInput | null,
  operation: string,
): Promise<{ response: ParsedFirmwareResponse; retriesUsed: number }> {
  if (!identifier) {
    throw new Error("Validation identifier is required.");
  }

  const retryDelaysMs = [250, 750];
  let lastResponse = await client.get("/todos/details", identifier as Record<string, unknown>);

  if (lastResponse.success && lastResponse.errors.length === 0) {
    return { response: lastResponse, retriesUsed: 0 };
  }

  for (let index = 0; index < retryDelaysMs.length; index += 1) {
    if (!shouldRetryValidation(lastResponse, identifier, operation)) {
      return { response: lastResponse, retriesUsed: index };
    }

    await delay(retryDelaysMs[index]);
    lastResponse = await client.get("/todos/details", identifier as Record<string, unknown>);

    if (lastResponse.success && lastResponse.errors.length === 0) {
      return { response: lastResponse, retriesUsed: index + 1 };
    }
  }

  return { response: lastResponse, retriesUsed: retryDelaysMs.length };
}

function enrichMutationError(
  error: unknown,
  params: {
    readonly generatedExternalRef: string | null;
    readonly validationRetriesUsed: number;
    readonly requestPath: string;
    readonly requestIdentifier: IdentifierInput | null;
  },
): unknown {
  if (!(error instanceof FirmwareApiError)) {
    return error;
  }

  return new FirmwareApiError(error.message, {
    ...error.structuredContent,
    generated_external_ref: params.generatedExternalRef,
    validation_retries_used: params.validationRetriesUsed,
    request: requestSummary("POST", params.requestPath, params.requestIdentifier),
  });
}
