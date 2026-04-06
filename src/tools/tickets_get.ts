/**
 * Registers the tickets_get tool for loading full ticket details.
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

export function registerTicketsGetTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_get",
    {
      title: "Ticket Details",
      description: "Load full ticket details using external_ref, id or nr.",
      inputSchema: identifierInputShape,
    },
    async (input) =>
      withParsedInput("tickets_get", identifierInputSchema, input, async (parsedInput) =>
        executeReadTool(context, "tickets_get", "/todos/details", buildMutationBody(parsedInput)),
      ),
  );
}
