/**
 * Registers the tickets_update tool with mandatory draftUpdate enforcement.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  buildAssigneeAwareMutationBody,
  executeMutationTool,
  type ToolContext,
  updateMutationInputSchema,
  updateMutationInputShape,
  withParsedInput,
} from "./shared.js";

export function registerTicketsUpdateTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_update",
    {
      title: "Ticket Update",
      description: "Update an existing ticket after draft validation. Prefer title, description, note, customer_id, status and assignee_hint helper fields.",
      inputSchema: updateMutationInputShape,
    },
    async (input) =>
      withParsedInput("tickets_update", updateMutationInputSchema, input, async (parsedInput) => {
        const prepared = await buildAssigneeAwareMutationBody(context, parsedInput, { required: false });
        return executeMutationTool(context, {
          operation: "tickets_update",
          endpoint: "/todos/update",
          body: prepared.body,
          draftMode: "update",
          assigneeResolution: prepared.resolution,
        });
      }),
  );
}
