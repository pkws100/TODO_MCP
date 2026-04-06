/**
 * Registers the tickets_upsert tool with mandatory draftCreate enforcement.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  buildAssigneeAwareMutationBody,
  createMutationInputSchema,
  createMutationInputShape,
  executeMutationTool,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerTicketsUpsertTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_upsert",
    {
      title: "Ticket Upsert",
      description: "Create or update a ticket idempotently. Prefer title, description, note, customer_id, status and assignee_hint helper fields.",
      inputSchema: createMutationInputShape,
    },
    async (input) =>
      withParsedInput("tickets_upsert", createMutationInputSchema, input, async (parsedInput) => {
        const prepared = await buildAssigneeAwareMutationBody(context, parsedInput, { required: true });
        return executeMutationTool(context, {
          operation: "tickets_upsert",
          endpoint: "/todos/upsert",
          body: prepared.body,
          draftMode: "create",
          assigneeResolution: prepared.resolution,
        });
      }),
  );
}
