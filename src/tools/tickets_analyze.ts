/**
 * Registers the tickets_analyze tool for structured single-ticket analysis.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  buildMutationBody,
  executeReadTool,
  identifierInputSchema,
  identifierInputShape,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerTicketsAnalyzeTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_analyze",
    {
      title: "Ticket Analyze",
      description: "Analyze one ticket through the todos_mcp/analyze endpoint.",
      inputSchema: identifierInputShape,
    },
    async (input) =>
      withParsedInput("tickets_analyze", identifierInputSchema, input, async (parsedInput) =>
        executeReadTool(context, "tickets_analyze", "/todos_mcp/analyze", buildMutationBody(parsedInput)),
      ),
  );
}
