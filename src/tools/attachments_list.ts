/**
 * Registers the attachments_list tool for reading attachment metadata.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  buildMutationBody,
  executeReadTool,
  identifierInputSchema,
  identifierInputShape,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

export function registerAttachmentsListTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "attachments_list",
    {
      title: "Attachment List",
      description: "List attachment metadata for a ticket.",
      inputSchema: identifierInputShape,
    },
    async (input) =>
      withParsedInput("attachments_list", identifierInputSchema, input, async (parsedInput) =>
        executeReadTool(context, "attachments_list", "/todos/attachmentList", buildMutationBody(parsedInput)),
      ),
  );
}
