/**
 * Builds runtime dependencies and identical MCP server instances for each transport.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AssigneeDirectory } from "./assignee_resolver.js";
import type { AppConfig } from "./config.js";
import { FirmwareRestClient } from "./rest_client.js";
import { registerServerSurface } from "./tool_registry.js";

const SERVER_VERSION = "1.0.0";

export interface ServerRuntime {
  readonly config: AppConfig;
  readonly client: FirmwareRestClient;
  readonly assignees: AssigneeDirectory;
}

export function createServerRuntime(config: AppConfig): ServerRuntime {
  const client = new FirmwareRestClient(config);
  return {
    config,
    client,
    assignees: new AssigneeDirectory(config, client),
  };
}

export function createTodosMcpServer(runtime: ServerRuntime): McpServer {
  const server = new McpServer({
    name: runtime.config.serverName,
    version: SERVER_VERSION,
  });

  registerServerSurface(server, { client: runtime.client, assignees: runtime.assignees });
  return server;
}
