/**
 * Registers the assignees_list tool for easy responsible-person lookup.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AssigneeCatalogEntry } from "../assignee_resolver.js";
import { createErrorResult, createSuccessResult } from "../response_parser.js";
import type { ToolResponsePayload } from "../types.js";
import {
  assigneesListInputSchema,
  assigneesListInputShape,
  type ToolContext,
  withParsedInput,
} from "./shared.js";

function summarizeAssignees(items: readonly AssigneeCatalogEntry[], search: string | null): string {
  if (items.length === 0) {
    return search
      ? `assignees_list: Keine Verantwortlichen fuer "${search}" gefunden.`
      : "assignees_list: Keine Verantwortlichen gefunden.";
  }

  const preview = items
    .slice(0, 5)
    .map((item) => {
      const name = typeof item.name === "string" ? item.name : "Unbekannt";
      const id = typeof item.id === "number" ? `id ${item.id}` : "ohne ID";
      const assignable = item.assignable === true ? "zuweisbar" : "nur Info";
      return `${name} (${id}, ${assignable})`;
    })
    .join("; ");

  return [
    search
      ? `assignees_list fuer "${search}": ${items.length} Treffer.`
      : `assignees_list: ${items.length} Verantwortliche.`,
    `Top-Eintraege: ${preview}.`,
  ].join(" ");
}

export function registerAssigneesListTool(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "assignees_list",
    {
      title: "Assignees List",
      description: "List available responsibles and assignee aliases for routing and ticket creation.",
      inputSchema: assigneesListInputShape,
    },
    async (input) =>
      withParsedInput("assignees_list", assigneesListInputSchema, input, async (parsedInput) => {
        try {
          const catalog = await context.assignees.list(parsedInput.search ?? null);
          const payload: ToolResponsePayload = {
            ok: true,
            code: "ASSIGNEES_LIST_OK",
            message: "Die Verantwortlichen wurden geladen.",
            warnings: catalog.warnings,
            errors: [],
            data: {
              count: catalog.items.length,
              items: catalog.items,
            },
            meta: catalog.meta,
          };

          return createSuccessResult(
            payload,
            "assignees_list completed.",
            summarizeAssignees(catalog.items, parsedInput.search ?? null),
          );
        } catch (error) {
          return createErrorResult(error, "assignees_list failed.");
        }
      }),
  );
}
