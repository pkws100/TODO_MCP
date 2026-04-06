/**
 * Registers the tickets_assign tool without any draft pre-step.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  assignMutationInputSchema,
  assignMutationInputShape,
  buildAssignMutationBody,
  executeMutationTool,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerTicketsAssignTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_assign",
    {
      title: "Ticket Assign",
      description: "Assign owner or participants. Prefer owner_id, participant_ids or assignee_hint for person, team or department routing.",
      inputSchema: assignMutationInputShape,
    },
    async (input) =>
      withParsedInput("tickets_assign", assignMutationInputSchema, input, async (parsedInput) => {
        const prepared = await buildAssignMutationBody(context, parsedInput);
        return executeMutationTool(context, {
          operation: "tickets_assign",
          endpoint: "/todos/assign",
          body: prepared.body,
          assigneeResolution: prepared.resolution,
        });
      }),
  );
}
