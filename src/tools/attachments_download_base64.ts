/**
 * Registers the attachments_download_base64 tool with mode=base64 enforced.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  attachmentActionInputSchema,
  attachmentActionInputShape,
  buildAttachmentActionBody,
  executeReadTool,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerAttachmentsDownloadBase64Tool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "attachments_download_base64",
    {
      title: "Attachment Download Base64",
      description: "Download attachment content as base64. Provide attachment_id directly instead of raw payload guessing.",
      inputSchema: attachmentActionInputShape,
    },
    async (input) =>
      withParsedInput("attachments_download_base64", attachmentActionInputSchema, input, async (parsedInput) =>
        executeReadTool(context, "attachments_download_base64", "/todos/attachmentDownload", {
          ...buildAttachmentActionBody(parsedInput),
          mode: "base64",
        }),
      ),
  );
}
