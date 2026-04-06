/**
 * Registers the tickets_get tool for loading full ticket details.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  buildMutationBody,
  executeReadTool,
  ticketDetailsInputSchema,
  ticketDetailsInputShape,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerTicketsGetTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_get",
    {
      title: "Ticket Details",
      description: "Load full ticket details using external_ref, id or nr. Use full_description when the user explicitly asks for the complete task text.",
      inputSchema: ticketDetailsInputShape,
    },
    async (input) =>
      withParsedInput("tickets_get", ticketDetailsInputSchema, input, async (parsedInput) =>
        executeReadTool(
          context,
          "tickets_get",
          "/todos/details",
          buildMutationBody(parsedInput, ["full_description", "full_text", "full_note"]),
        ),
      ),
  );
}
