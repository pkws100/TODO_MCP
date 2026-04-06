/**
 * Registers the tickets_search tool for MCP-friendly ticket discovery.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  buildQuery,
  executeReadTool,
  searchInputSchema,
  searchInputShape,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerTicketsSearchTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_search",
    {
      title: "Ticket Search",
      description: "Search tickets by keyword, title or content through the LLM-friendly todos_mcp/search endpoint.",
      inputSchema: searchInputShape,
    },
    async (input) =>
      withParsedInput("tickets_search", searchInputSchema, input, async (parsedInput) =>
        executeReadTool(
          context,
          "tickets_search",
          "/todos_mcp/search",
          buildQuery(parsedInput),
        ),
      ),
  );
}
