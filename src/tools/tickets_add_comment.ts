/**
 * Registers the tickets_add_comment tool without any draft pre-step.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  buildCommentMutationBody,
  commentMutationInputSchema,
  commentMutationInputShape,
  executeMutationTool,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerTicketsAddCommentTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "tickets_add_comment",
    {
      title: "Ticket Add Comment",
      description: "Append a timeline comment. Prefer comment, note or message instead of raw payload guessing.",
      inputSchema: commentMutationInputShape,
    },
    async (input) =>
      withParsedInput("tickets_add_comment", commentMutationInputSchema, input, async (parsedInput) =>
        executeMutationTool(context, {
          operation: "tickets_add_comment",
          endpoint: "/todos/addComment",
          body: buildCommentMutationBody(parsedInput),
        }),
      ),
  );
}
