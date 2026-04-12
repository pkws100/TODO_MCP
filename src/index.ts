/**
 * Boots the Todos MCP server over STDIO and optional authenticated HTTP transport.
 */
import type { Server } from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { startHttpServer } from "./http_server.js";
import { writeLog } from "./logger.js";
import { createServerRuntime, createTodosMcpServer } from "./server_factory.js";

interface RuntimeHandles {
  readonly close: () => Promise<void>;
}

async function startStdioServer(runtime: ReturnType<typeof createServerRuntime>): Promise<RuntimeHandles> {
  const server = createTodosMcpServer(runtime);
  const transport = new StdioServerTransport();

  transport.onerror = (error) => {
    writeLog(runtime.config.logLevel, "error", `STDIO transport error: ${error.message}`);
  };

  await server.connect(transport);
  writeLog(runtime.config.logLevel, "info", `${runtime.config.serverName} connected over STDIO.`);

  return {
    close: async () => {
      await transport.close();
      await server.close();
    },
  };
}

async function closeHttpServer(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

async function main(): Promise<void> {
  const config = loadConfig();
  const runtime = createServerRuntime(config);
  const handles: Array<() => Promise<void>> = [];
  let httpServer: Server | null = null;

  if (config.stdioEnabled) {
    const stdio = await startStdioServer(runtime);
    handles.push(stdio.close);
  } else {
    writeLog(config.logLevel, "info", "STDIO transport disabled.");
  }

  if (config.http.enabled) {
    httpServer = await startHttpServer(runtime);
    handles.push(async () => {
      if (httpServer) {
        await closeHttpServer(httpServer);
      }
    });

    writeLog(
      config.logLevel,
      "info",
      `${config.serverName} listening on http://${config.http.host}:${config.http.port}${config.http.basePath}`,
    );
    writeLog(
      config.logLevel,
      "info",
      `HTTP config: allowed_hosts=${config.http.allowedHosts.join(",")} relaxed_accept=${String(config.http.relaxedAccept)} request_logging=${String(config.http.requestLogging)}`,
    );
  } else {
    writeLog(config.logLevel, "info", "HTTP transport disabled.");
  }

  const shutdown = async (signal: string): Promise<void> => {
    writeLog(config.logLevel, "info", `Received ${signal}, shutting down MCP transports.`);
    await Promise.allSettled(handles.map((close) => close()));
    process.exit(0);
  };

  process.once("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.once("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

void main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`[error] ${message}\n`);
  process.exitCode = 1;
});
