/**
 * Provides typed GET and POST access to the Firmware Todos REST API.
 */
import type { AppConfig } from "./config.js";
import type { ParsedFirmwareResponse } from "./types.js";
import { parseFirmwareEnvelope } from "./response_parser.js";

function normalizePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

function parseJsonResponse(text: string): {
  readonly raw: unknown;
  readonly recovered: boolean;
} {
  if (text.length === 0) {
    return { raw: {}, recovered: false };
  }

  try {
    return {
      raw: JSON.parse(text),
      recovered: false,
    };
  } catch {
    const candidates = ['{"success"', '{"code"', '{"message"', "{\r\n\"success\"", "{\n\"success\""];

    const extractBalancedJsonObject = (source: string, startIndex: number): string | null => {
      let depth = 0;
      let inString = false;
      let escaped = false;

      for (let index = startIndex; index < source.length; index += 1) {
        const char = source[index];

        if (inString) {
          if (escaped) {
            escaped = false;
            continue;
          }

          if (char === "\\") {
            escaped = true;
            continue;
          }

          if (char === "\"") {
            inString = false;
          }

          continue;
        }

        if (char === "\"") {
          inString = true;
          continue;
        }

        if (char === "{") {
          depth += 1;
          continue;
        }

        if (char === "}") {
          depth -= 1;
          if (depth === 0) {
            return source.slice(startIndex, index + 1);
          }
        }
      }

      return null;
    };

    const isEnvelopeShape = (value: unknown): boolean => {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return false;
      }

      const record = value as Record<string, unknown>;
      return "success" in record
        && ("code" in record || "warnings" in record || "errors" in record || "meta" in record || "data" in record);
    };

    let fallbackParsed: unknown = null;

    for (const marker of candidates) {
      let searchIndex = text.indexOf(marker);

      while (searchIndex >= 0) {
        const candidate = extractBalancedJsonObject(text, searchIndex) ?? text.slice(searchIndex).trim();
        try {
          const parsed = JSON.parse(candidate);
          if (isEnvelopeShape(parsed)) {
            return {
              raw: parsed,
              recovered: true,
            };
          }

          fallbackParsed = parsed;
        } catch {
          // Keep searching for a parseable envelope.
        }

        searchIndex = text.indexOf(marker, searchIndex + marker.length);
      }
    }

    if (fallbackParsed !== null) {
      return {
        raw: fallbackParsed,
        recovered: true,
      };
    }

    throw new Error("No recoverable JSON payload found in the response body.");
  }
}

function appendQuery(url: URL, query?: Record<string, unknown>): void {
  if (!query) {
    return;
  }

  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) {
      continue;
    }

    if (Array.isArray(value) || typeof value === "object") {
      url.searchParams.set(key, JSON.stringify(value));
      continue;
    }

    url.searchParams.set(key, String(value));
  }
}

export class FirmwareRestClient {
  private readonly baseUrl: string;

  private readonly apiKey: string;

  private readonly timeoutMs: number;

  public constructor(config: AppConfig) {
    this.baseUrl = config.baseUrl;
    this.apiKey = config.apiKey;
    this.timeoutMs = config.timeoutMs;
  }

  public async get<TData = unknown>(
    path: string,
    query?: Record<string, unknown>,
  ): Promise<ParsedFirmwareResponse<TData>> {
    return this.request<TData>("GET", path, { query });
  }

  public async post<TData = unknown>(
    path: string,
    body?: Record<string, unknown>,
  ): Promise<ParsedFirmwareResponse<TData>> {
    return this.request<TData>("POST", path, { body });
  }

  private async request<TData = unknown>(
    method: "GET" | "POST",
    path: string,
    options: {
      readonly query?: Record<string, unknown>;
      readonly body?: Record<string, unknown>;
    },
  ): Promise<ParsedFirmwareResponse<TData>> {
    const normalizedPath = normalizePath(path);
    const url = new URL(`${this.baseUrl}${normalizedPath}`);
    appendQuery(url, options.query);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(url, {
        method,
        headers: {
          "X-API-Key": this.apiKey,
          ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
        },
        body: method === "POST" ? JSON.stringify(options.body ?? {}) : undefined,
        signal: controller.signal,
      });

      const text = await response.text();
      let raw: unknown = null;
      let recovered = false;

      try {
        const parsed = parseJsonResponse(text);
        raw = parsed.raw;
        recovered = parsed.recovered;
      } catch {
        raw = {
          success: false,
          message: "The Firmware API returned non-JSON content.",
          errors: [{ message: text || "Empty response body." }],
          meta: { http_status: response.status },
        };
      }

      if (recovered && raw && typeof raw === "object" && !Array.isArray(raw)) {
        const record = raw as Record<string, unknown>;
        const meta = record.meta && typeof record.meta === "object" && !Array.isArray(record.meta)
          ? { ...(record.meta as Record<string, unknown>) }
          : {};
        meta.response_recovered_from_noisy_output = true;
        record.meta = meta;
      }

      return parseFirmwareEnvelope<TData>({
        raw,
        httpStatus: response.status,
        path: normalizedPath,
        method,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown network error";
      return parseFirmwareEnvelope<TData>({
        raw: {
          success: false,
          message: "The Firmware API request failed before a valid response was received.",
          errors: [{ message }],
        },
        httpStatus: 0,
        path: normalizedPath,
        method,
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}
