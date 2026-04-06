/**
 * Registers the attachments_delete tool for attachment removal.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  attachmentActionInputSchema,
  attachmentActionInputShape,
  buildAttachmentActionBody,
  executeMutationTool,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerAttachmentsDeleteTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "attachments_delete",
    {
      title: "Attachment Delete",
      description: "Delete an attachment by attachment_id and validate the ticket state afterwards.",
      inputSchema: attachmentActionInputShape,
    },
    async (input) =>
      withParsedInput("attachments_delete", attachmentActionInputSchema, input, async (parsedInput) =>
        executeMutationTool(context, {
          operation: "attachments_delete",
          endpoint: "/todos/attachmentDelete",
          body: buildAttachmentActionBody(parsedInput),
        }),
      ),
  );
}
