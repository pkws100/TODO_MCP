/**
 * Registers the health tool for basic API connectivity checks.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  executeReadTool,
  noInputSchema,
  noInputShape,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerHealthTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "health",
    {
      title: "Health",
      description: "Check connectivity to the Firmware Todos REST API.",
      inputSchema: noInputShape,
    },
    async (input) =>
      withParsedInput("health", noInputSchema, input, async () =>
        executeReadTool(context, "health", "/todos/index", {}),
      ),
  );
}
