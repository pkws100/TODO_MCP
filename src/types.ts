/**
 * Defines shared runtime types for REST parsing, identifiers and MCP outputs.
 */
export type PrimitiveIdentifier = string | number;

export interface IdentifierInput {
  external_ref?: PrimitiveIdentifier;
  id?: PrimitiveIdentifier;
  nr?: PrimitiveIdentifier;
}

export interface FirmwareIssue {
  code: string | number | null;
  message: string;
  details?: unknown;
}

export interface ParsedFirmwareResponse<TData = unknown> {
  success: boolean;
  code: string | number | null;
  message: string;
  data: TData | null;
  warnings: FirmwareIssue[];
  errors: FirmwareIssue[];
  meta: Record<string, unknown> | null;
  httpStatus: number;
  path: string;
  method: "GET" | "POST";
  raw: unknown;
}

export interface ToolRequestSummary {
  method: "GET" | "POST";
  path: string;
  identifier?: IdentifierInput | null;
}

export interface ToolResponseSnapshot<TData = unknown> {
  [key: string]: unknown;
  ok: boolean;
  code: string | number | null;
  message: string;
  warnings: FirmwareIssue[];
  errors: FirmwareIssue[];
  data: TData | null;
  meta: Record<string, unknown> | null;
}

export interface ToolResponsePayload<TData = unknown> extends ToolResponseSnapshot<TData> {
  [key: string]: unknown;
  request?: ToolRequestSummary;
  draft?: ToolResponseSnapshot;
  mutation?: ToolResponseSnapshot;
  validation?: ToolResponseSnapshot;
  ticket?: unknown;
}

export interface McpToolTextContent {
  type: "text";
  text: string;
}

export interface McpToolResult<TStructured = ToolResponsePayload> {
  [key: string]: unknown;
  content: McpToolTextContent[];
  structuredContent?: TStructured;
  isError?: boolean;
}
