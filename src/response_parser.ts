/**
 * Normalizes Firmware REST envelopes and formats MCP-friendly success/error results.
 */
import type {
  FirmwareIssue,
  McpToolResult,
  ParsedFirmwareResponse,
  ToolResponsePayload,
} from "./types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeBoolean(value: unknown): boolean {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return value !== 0;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["1", "true", "yes", "ok", "success"].includes(normalized)) {
      return true;
    }

    if (["0", "false", "no", "error", "failed"].includes(normalized)) {
      return false;
    }
  }

  return false;
}

function normalizeCode(value: unknown): string | number | null {
  return typeof value === "string" || typeof value === "number" ? value : null;
}

function normalizeMessage(value: unknown): string {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : "The Firmware API returned no message.";
}

function normalizeIssues(value: unknown): FirmwareIssue[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((entry): FirmwareIssue => {
    if (typeof entry === "string") {
      return { code: null, message: entry };
    }

    if (!isRecord(entry)) {
      return { code: null, message: JSON.stringify(entry) };
    }

    const message = typeof entry.message === "string"
      ? entry.message
      : typeof entry.text === "string"
        ? entry.text
        : JSON.stringify(entry);

    return {
      code: normalizeCode(entry.code),
      message,
      details: entry,
    };
  });
}

function normalizeValidationIssues(value: unknown): FirmwareIssue[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const issues: FirmwareIssue[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }

    const level = typeof entry.level === "string" ? entry.level.trim().toLowerCase() : "";
    if (level !== "error") {
      continue;
    }

    const field = typeof entry.field === "string" && entry.field.trim().length > 0
      ? entry.field.trim()
      : null;
    const message = typeof entry.message === "string" && entry.message.trim().length > 0
      ? entry.message.trim()
      : "Draft validation failed.";

    issues.push({
      code: field,
      message: field ? `${field}: ${message}` : message,
      details: entry,
    });
  }

  return issues;
}

export function formatIssues(issues: readonly FirmwareIssue[]): string {
  if (issues.length === 0) {
    return "none";
  }

  return issues
    .map((issue) => (issue.code === null ? issue.message : `[${issue.code}] ${issue.message}`))
    .join("; ");
}

export function parseFirmwareEnvelope<TData = unknown>(params: {
  readonly raw: unknown;
  readonly httpStatus: number;
  readonly path: string;
  readonly method: "GET" | "POST";
}): ParsedFirmwareResponse<TData> {
  const record = isRecord(params.raw) ? params.raw : {};
  const warnings = normalizeIssues(record.warnings);
  const errors = normalizeIssues(record.errors);
  const success = "success" in record
    ? normalizeBoolean(record.success)
    : params.httpStatus >= 200 && params.httpStatus < 300 && errors.length === 0;

  return {
    success,
    code: normalizeCode(record.code),
    message: normalizeMessage(record.message),
    data: ("data" in record ? (record.data as TData) : null) ?? null,
    warnings,
    errors,
    meta: isRecord(record.meta) ? record.meta : null,
    httpStatus: params.httpStatus,
    path: params.path,
    method: params.method,
    raw: params.raw,
  };
}

export function toResponseSnapshot<TData = unknown>(
  response: ParsedFirmwareResponse<TData>,
): ToolResponsePayload<TData> {
  return {
    ok: response.errors.length === 0 && response.success,
    code: response.code,
    message: response.message,
    warnings: response.warnings,
    errors: response.errors,
    data: response.data,
    meta: response.meta,
  };
}

function createResponseText(payload: ToolResponsePayload, fallbackMessage: string): string {
  const base = payload.message || fallbackMessage;

  if (payload.errors.length > 0) {
    return `${base} Errors: ${formatIssues(payload.errors)}`;
  }

  if (payload.warnings.length > 0) {
    return `${base} Warnings: ${formatIssues(payload.warnings)}`;
  }

  return base;
}

export class FirmwareApiError extends Error {
  public readonly structuredContent: ToolResponsePayload;

  public constructor(message: string, structuredContent: ToolResponsePayload) {
    super(message);
    this.name = "FirmwareApiError";
    this.structuredContent = structuredContent;
  }
}

export function assertSuccessfulResponse<TData>(
  response: ParsedFirmwareResponse<TData>,
  fallbackMessage: string,
): ParsedFirmwareResponse<TData> {
  if (response.errors.length > 0 || !response.success) {
    const structuredContent: ToolResponsePayload<TData> = {
      ...toResponseSnapshot(response),
      ok: false,
      message: response.message || fallbackMessage,
    };

    throw new FirmwareApiError(createResponseText(structuredContent, fallbackMessage), structuredContent);
  }

  return response;
}

export function assertNoValidationErrors<TData>(
  response: ParsedFirmwareResponse<TData>,
  fallbackMessage: string,
): ParsedFirmwareResponse<TData> {
  const record = isRecord(response.data) ? response.data : null;
  const validationIssues = normalizeValidationIssues(record?.validations);

  if (validationIssues.length === 0) {
    return response;
  }

  const structuredContent: ToolResponsePayload<TData> = {
    ...toResponseSnapshot(response),
    ok: false,
    message: response.message || fallbackMessage,
    errors: validationIssues,
  };

  throw new FirmwareApiError(createResponseText(structuredContent, fallbackMessage), structuredContent);
}

export function createSuccessResult<TData>(
  payload: ToolResponsePayload<TData>,
  fallbackMessage: string,
  responseText?: string,
): McpToolResult<ToolResponsePayload<TData>> {
  return {
    content: [
      {
        type: "text",
        text: createResponseText(
          {
            ...payload,
            message: responseText ?? payload.message,
          },
          fallbackMessage,
        ),
      },
    ],
    structuredContent: payload,
  };
}

export function createErrorResult(
  error: unknown,
  fallbackMessage: string,
): McpToolResult<ToolResponsePayload> {
  if (error instanceof FirmwareApiError) {
    return {
      content: [
        {
          type: "text",
          text: error.message,
        },
      ],
      structuredContent: error.structuredContent,
      isError: true,
    };
  }

  const message = error instanceof Error ? error.message : fallbackMessage;
  const payload: ToolResponsePayload = {
    ok: false,
    code: null,
    message,
    warnings: [],
    errors: [{ code: null, message }],
    data: null,
    meta: null,
  };

  return {
    content: [
      {
        type: "text",
        text: createResponseText(payload, fallbackMessage),
      },
    ],
    structuredContent: payload,
    isError: true,
  };
}
