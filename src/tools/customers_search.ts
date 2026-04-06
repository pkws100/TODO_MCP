/**
 * Registers the customers_search tool for customer lookups.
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

export function registerCustomersSearchTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "customers_search",
    {
      title: "Customer Search",
      description: "Search customers for id resolution during ticket work.",
      inputSchema: searchInputShape,
    },
    async (input) =>
      withParsedInput("customers_search", searchInputSchema, input, async (parsedInput) =>
        executeReadTool(
          context,
          "customers_search",
          "/todos/customerSearch",
          buildQuery(parsedInput),
        ),
      ),
  );
}
