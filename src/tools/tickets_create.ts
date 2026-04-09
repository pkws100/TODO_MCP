/**
 * Registers the tickets_create tool with mandatory draftCreate enforcement.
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

export function registerTicketsCreateTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_create",
    {
      title: "Ticket Create",
      description: "Create a new ticket after draft validation. Prefer title, description, note, customer_id, status and assignee_hint helper fields.",
      inputSchema: createMutationInputShape,
    },
    async (input) =>
      withParsedInput("tickets_create", createMutationInputSchema, input, async (parsedInput) => {
        const prepared = await buildAssigneeAwareMutationBody(context, parsedInput, {
          required: true,
          ensureExternalRef: true,
        });
        return executeMutationTool(context, {
          operation: "tickets_create",
          endpoint: "/todos/create",
          body: prepared.body,
          draftMode: "create",
          assigneeResolution: prepared.resolution,
          generatedExternalRef: prepared.generatedExternalRef,
        });
      }),
  );
}
