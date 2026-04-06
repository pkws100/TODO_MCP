/**
 * Registers the tickets_set_status tool without any draft pre-step.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  buildStatusMutationBody,
  executeMutationTool,
  statusMutationInputSchema,
  statusMutationInputShape,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerTicketsSetStatusTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_set_status",
    {
      title: "Ticket Set Status",
      description: "Change ticket status. Prefer status plus close_note or abschlussnotiz when closing a ticket as erledigt/done.",
      inputSchema: statusMutationInputShape,
    },
    async (input) =>
      withParsedInput("tickets_set_status", statusMutationInputSchema, input, async (parsedInput) =>
        executeMutationTool(context, {
          operation: "tickets_set_status",
          endpoint: "/todos/setStatus",
          body: buildStatusMutationBody(parsedInput),
        }),
      ),
  );
}
