/**
 * Registers the tickets_list tool for status-aware ticket overviews.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  buildQuery,
  executeReadTool,
  listInputSchema,
  listInputShape,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerTicketsListTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_list",
    {
      title: "Ticket List",
      description: "List tickets for overview and status-based discovery through /todos/list. Use scope=open|all for open-only vs full-ticket overviews.",
      inputSchema: listInputShape,
    },
    async (input) =>
      withParsedInput("tickets_list", listInputSchema, input, async (parsedInput) =>
        executeReadTool(
          context,
          "tickets_list",
          "/todos/list",
          buildQuery(parsedInput),
        ),
      ),
  );
}
