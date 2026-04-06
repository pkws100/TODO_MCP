/**
 * Hosts the Todos MCP surface over optional authenticated Streamable HTTP.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import type { LogLevel } from "./config.js";
import { writeLog } from "./logger.js";
import { createTodosMcpServer, type ServerRuntime } from "./server_factory.js";

function jsonResponse(
  response: ServerResponse,
  statusCode: number,
  payload: unknown,
  extraHeaders?: Record<string, string>,
): void {
  response.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  response.end(JSON.stringify(payload));
}

function jsonRpcError(code: number, message: string): Record<string, unknown> {
  return {
    jsonrpc: "2.0",
    error: {
      code,
      message,
    },
    id: null,
  };
}

function extractBearerToken(headerValue: string | string[] | undefined): string | null {
  if (!headerValue) {
    return null;
  }

  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const [scheme, ...rest] = raw.trim().split(/\s+/);

  if (!scheme || scheme.toLowerCase() !== "bearer" || rest.length === 0) {
    return null;
  }

  return rest.join(" ");
}

function tokensMatch(expected: string, actual: string | null): boolean {
  if (!actual) {
    return false;
  }

  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);

  if (expectedBuffer.length !== actualBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, actualBuffer);
}

function isAuthorized(request: IncomingMessage, token: string): boolean {
  return tokensMatch(token, extractBearerToken(request.headers.authorization));
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (text.length === 0) {
    return {};
  }

  return JSON.parse(text);
}

async function closeTransportServer(
  transport: StreamableHTTPServerTransport,
  server: { close: () => Promise<void> },
  logLevel: LogLevel,
): Promise<void> {
  try {
    await transport.close();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    writeLog(logLevel, "warn", `HTTP transport shutdown warning: ${message}`);
  }

  try {
    await server.close();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    writeLog(logLevel, "warn", `HTTP MCP server shutdown warning: ${message}`);
  }
}

async function handleMcpRequest(
  request: IncomingMessage,
  response: ServerResponse,
  runtime: ServerRuntime,
): Promise<void> {
  if (request.method !== "POST") {
    const statusCode = request.method === "DELETE" || request.method === "GET" ? 405 : 405;
    jsonResponse(response, statusCode, jsonRpcError(-32000, "Method not allowed."));
    return;
  }

  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch {
    jsonResponse(response, 400, jsonRpcError(-32700, "Parse error."));
    return;
  }

  const mcpServer = createTodosMcpServer(runtime);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  transport.onerror = (error) => {
    writeLog(runtime.config.logLevel, "error", `HTTP transport error: ${error.message}`);
  };

  const cleanup = async (): Promise<void> => closeTransportServer(transport, mcpServer, runtime.config.logLevel);
  response.once("close", () => {
    void cleanup();
  });

  try {
    await mcpServer.connect(transport);
    await transport.handleRequest(request, response, body as JSONRPCMessage | JSONRPCMessage[]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown MCP HTTP error";
    writeLog(runtime.config.logLevel, "error", `HTTP MCP request failed: ${message}`);

    if (!response.headersSent) {
      jsonResponse(response, 500, jsonRpcError(-32603, "Internal server error."));
    }
  }
}

async function handleHttpRequest(
  request: IncomingMessage,
  response: ServerResponse,
  runtime: ServerRuntime,
): Promise<void> {
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? runtime.config.http.host}`);
  const healthPath = runtime.config.http.basePath === "/"
    ? "/health"
    : `${runtime.config.http.basePath}/health`;

  if (url.pathname !== runtime.config.http.basePath && url.pathname !== healthPath) {
    jsonResponse(response, 404, { ok: false, message: "Not found." });
    return;
  }

  const token = runtime.config.http.bearerToken;
  if (!token || !isAuthorized(request, token)) {
    jsonResponse(
      response,
      401,
      { ok: false, message: "Unauthorized." },
      { "WWW-Authenticate": "Bearer" },
    );
    return;
  }

  if (url.pathname === healthPath) {
    if (request.method !== "GET") {
      jsonResponse(response, 405, { ok: false, message: "Method not allowed." });
      return;
    }

    jsonResponse(response, 200, {
      ok: true,
      message: "Todos MCP HTTP endpoint is healthy.",
      data: {
        transport: "http",
        basePath: runtime.config.http.basePath,
        host: runtime.config.http.host,
        port: runtime.config.http.port,
        stdio_enabled: runtime.config.stdioEnabled,
      },
    });
    return;
  }

  await handleMcpRequest(request, response, runtime);
}

export async function startHttpServer(runtime: ServerRuntime): Promise<Server> {
  const server = createServer((request, response) => {
    void handleHttpRequest(request, response, runtime);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(runtime.config.http.port, runtime.config.http.host, () => {
      server.off("error", reject);
      resolve();
    });
  });

  return server;
}
