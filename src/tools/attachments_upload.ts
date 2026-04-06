/**
 * Registers the attachments_upload tool for base64 attachment uploads.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  attachmentUploadInputSchema,
  attachmentUploadInputShape,
  buildAttachmentUploadBody,
  executeMutationTool,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerAttachmentsUploadTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "attachments_upload",
    {
      title: "Attachment Upload",
      description: "Upload an attachment. Prefer filename plus mime_type/content_base64 or filename plus content_type/content.",
      inputSchema: attachmentUploadInputShape,
    },
    async (input) =>
      withParsedInput("attachments_upload", attachmentUploadInputSchema, input, async (parsedInput) =>
        executeMutationTool(context, {
          operation: "attachments_upload",
          endpoint: "/todos/attachmentUpload",
          body: buildAttachmentUploadBody(parsedInput),
        }),
      ),
  );
}
