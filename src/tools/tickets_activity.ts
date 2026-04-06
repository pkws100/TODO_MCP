/**
 * Registers the tickets_activity tool for reading ticket timeline events.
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

export function registerTicketsActivityTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_activity",
    {
      title: "Ticket Activity",
      description: "Read activity and timeline events for a single ticket.",
      inputSchema: identifierInputShape,
    },
    async (input) =>
      withParsedInput("tickets_activity", identifierInputSchema, input, async (parsedInput) =>
        executeReadTool(context, "tickets_activity", "/todos/activity", buildMutationBody(parsedInput)),
      ),
  );
}
