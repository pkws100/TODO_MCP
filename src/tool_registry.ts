/**
 * Registers the MCP tools and prompts exposed by the Todos server.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { registerAttachmentsDeleteTool } from "./tools/attachments_delete.js";
import { registerAttachmentsDownloadBase64Tool } from "./tools/attachments_download_base64.js";
import { registerAttachmentsListTool } from "./tools/attachments_list.js";
import { registerAttachmentsUploadTool } from "./tools/attachments_upload.js";
import { registerAssigneesListTool } from "./tools/assignees_list.js";
import { registerCustomersSearchTool } from "./tools/customers_search.js";
import { registerHealthTool } from "./tools/health.js";
import { registerTicketsActivityTool } from "./tools/tickets_activity.js";
import { registerTicketsAddCommentTool } from "./tools/tickets_add_comment.js";
import { registerTicketsAnalyzeTool } from "./tools/tickets_analyze.js";
import { registerTicketsAssignTool } from "./tools/tickets_assign.js";
import { registerTicketsCreateTool } from "./tools/tickets_create.js";
import { registerTicketsGetTool } from "./tools/tickets_get.js";
import { registerTicketsListTool } from "./tools/tickets_list.js";
import { registerTicketsNextTool } from "./tools/tickets_next.js";
import { registerTicketsSearchTool } from "./tools/tickets_search.js";
import { registerTicketsSetStatusTool } from "./tools/tickets_set_status.js";
import { registerTicketsTodayTool } from "./tools/tickets_today.js";
import { registerTicketsUpdateTool } from "./tools/tickets_update.js";
import { registerTicketsUpsertTool } from "./tools/tickets_upsert.js";
import type { ToolContext } from "./tools/shared.js";

function registerTicketWorkflowPrompt(server: McpServer): void {
  server.registerPrompt(
    "ticket_workflow",
    {
      title: "Ticket Workflow",
      description: "Guide the model through safe Firmware ticket reads and mutations.",
      argsSchema: {
        goal: z.string().optional(),
      },
    },
    ({ goal }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              "Follow the Firmware Todos workflow exactly.",
              goal ? `Goal: ${goal}` : "Goal: complete the user's ticket request safely.",
              "1. Use tickets_today for questions like 'Was haben wir heute zu tun?', 'Was ist heute faellig?' or 'What is due today?'.",
              "2. Use tickets_next for questions like 'Was ist das naechste Ticket?', 'Wer kann als naechstes was machen?' or 'What should we do next?'.",
              "3. Use tickets_today with assignee_hint or owner_id when the user asks what is due for a specific person, team or department.",
              "4. Use tickets_next with assignee_hint or owner_id when the user asks for the next task of a specific person, team or department.",
              "5. Use tickets_list for open-ticket overviews, status listings and questions like 'Welche Tickets sind offen?'. Use scope='all' for questions like 'Zeig mir alle Tickets'.",
              "6. Use tickets_search only for keyword, title or content search. Do not search for literal words like 'open', 'offen', 'today', 'heute' or 'next' when the user asks for ticket state, deadlines or next work.",
              "7. Use assignees_list when the user asks for available responsibles or names a team like IT instead of a numeric hauptverantwortlicher.",
              "8. For write tools, prefer helper fields like title, description, comment, owner_id, participant_ids, close_note, content and content_type instead of guessing raw REST field names.",
              "9. For write tools, pass assignee_hint when the user names a person, team or department instead of a numeric responsible ID.",
              "10. If the request says 'fuer die IT Abteilung' or 'for IT', route through assignee resolution instead of asking for hauptverantwortlicher first.",
              "11. Normalize common German and English status terms such as erledigt/done, cancelled/abgebrochen and in progress/in_bearbeitung through the MCP helper fields.",
              "12. When closing a ticket as erledigt/done, always send abschlussnotiz or close_note.",
              "13. Use comment for timeline comments and participant_ids for participant assignment.",
              "14. Resolve a specific ticket using external_ref first, then id, then nr.",
              "15. For tickets_create and tickets_upsert run todos_mcp/draftCreate before the mutation.",
              "16. For tickets_update run todos_mcp/draftUpdate before the mutation.",
              "17. Do not invent draft calls for comments, assignments, status changes or attachments.",
              "18. Treat errors as blocking and warnings as advisory unless the workflow explicitly stops on warnings.",
              "19. After every mutation, reload the ticket and validate the returned state before reporting success.",
            ].join("\n"),
          },
        },
      ],
    }),
  );
}

export function registerServerSurface(server: McpServer, context: ToolContext): void {
  registerHealthTool(server, context);
  registerAssigneesListTool(server, context);
  registerTicketsTodayTool(server, context);
  registerTicketsNextTool(server, context);
  registerTicketsListTool(server, context);
  registerTicketsSearchTool(server, context);
  registerTicketsAnalyzeTool(server, context);
  registerTicketsGetTool(server, context);
  registerTicketsCreateTool(server, context);
  registerTicketsUpsertTool(server, context);
  registerTicketsUpdateTool(server, context);
  registerTicketsSetStatusTool(server, context);
  registerTicketsAssignTool(server, context);
  registerTicketsAddCommentTool(server, context);
  registerTicketsActivityTool(server, context);
  registerCustomersSearchTool(server, context);
  registerAttachmentsListTool(server, context);
  registerAttachmentsUploadTool(server, context);
  registerAttachmentsDeleteTool(server, context);
  registerAttachmentsDownloadBase64Tool(server, context);
  registerTicketWorkflowPrompt(server);
}
