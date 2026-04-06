/**
 * Runs host-like STDIO smoke checks for foreign cwd and invalid routing setups.
 */
import { resolve as resolvePath } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

type Mode = "host" | "invalid-routing";

interface ToolCallResult {
  readonly content?: Array<{ readonly type: string; readonly text?: string }>;
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

function parseMode(argv: readonly string[]): Mode {
  const index = argv.findIndex((argument) => argument === "--mode");
  const value = index >= 0 ? argv[index + 1] : undefined;

  return value === "invalid-routing" ? "invalid-routing" : "host";
}

function log(message: string): void {
  process.stdout.write(`${message}\n`);
}

function envStrings(
  source: NodeJS.ProcessEnv,
  overrides: Record<string, string>,
): Record<string, string> {
  const entries = Object.entries(source).filter((entry): entry is [string, string] => entry[1] !== undefined);
  return Object.fromEntries([...entries, ...Object.entries(overrides)]);
}

function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function getContentText(result: ToolCallResult): string {
  const text = result.content?.find((entry) => entry.type === "text")?.text?.trim();
  ensure(text && text.length > 0, "Tool result did not include text content.");
  return text;
}

async function runHostSmoke(client: Client): Promise<void> {
  const health = await client.callTool({ name: "health", arguments: {} }) as ToolCallResult;
  ensure(!health.isError, "health failed in host smoke.");
  log(`health: ${getContentText(health)}`);

  const ticketsList = await client.callTool({ name: "tickets_list", arguments: {} }) as ToolCallResult;
  ensure(!ticketsList.isError, "tickets_list failed in host smoke.");
  log(`tickets_list: ${getContentText(ticketsList)}`);

  const ticketsListAll = await client.callTool({ name: "tickets_list", arguments: { scope: "all", limit: 5 } }) as ToolCallResult;
  ensure(!ticketsListAll.isError, "tickets_list scope=all failed in host smoke.");
  log(`tickets_list all: ${getContentText(ticketsListAll)}`);

  const ticketsToday = await client.callTool({
    name: "tickets_today",
    arguments: { assignee_hint: "IT Abteilung", days_ahead: 3 },
  }) as ToolCallResult;
  ensure(!ticketsToday.isError, "tickets_today failed in host smoke.");
  log(`tickets_today: ${getContentText(ticketsToday)}`);

  const ticketsBacklog = await client.callTool({
    name: "tickets_backlog",
    arguments: { assignee_hint: "IT Abteilung", limit: 5 },
  }) as ToolCallResult;
  ensure(!ticketsBacklog.isError, "tickets_backlog failed in host smoke.");
  log(`tickets_backlog: ${getContentText(ticketsBacklog)}`);

  const ticketsNext = await client.callTool({
    name: "tickets_next",
    arguments: {},
  }) as ToolCallResult;
  ensure(!ticketsNext.isError, "tickets_next failed in host smoke.");
  log(`tickets_next: ${getContentText(ticketsNext)}`);

  const assigneesList = await client.callTool({ name: "assignees_list", arguments: {} }) as ToolCallResult;
  ensure(!assigneesList.isError, "assignees_list failed in host smoke.");
  log(`assignees_list: ${getContentText(assigneesList)}`);

  if (process.env.SMOKE_ENABLE_WRITES === "true") {
    const created = await client.callTool({
      name: "tickets_create",
      arguments: {
        external_ref: `host-smoke-${Date.now()}`,
        assignee_hint: "IT Abteilung",
        title: "Host smoke ticket",
        description: "Created while the MCP server runs from a foreign cwd.",
      },
    }) as ToolCallResult;
    ensure(!created.isError, "tickets_create failed in host smoke.");
    log(`tickets_create: ${getContentText(created)}`);
  }
}

async function runInvalidRoutingSmoke(client: Client, invalidRoutingPath: string): Promise<void> {
  const health = await client.callTool({ name: "health", arguments: {} }) as ToolCallResult;
  ensure(!health.isError, "health should still work with invalid routing.");
  log(`health: ${getContentText(health)}`);

  const ticketsList = await client.callTool({ name: "tickets_list", arguments: {} }) as ToolCallResult;
  ensure(!ticketsList.isError, "tickets_list should still work with invalid routing.");
  log(`tickets_list: ${getContentText(ticketsList)}`);

  const ticketsListAll = await client.callTool({ name: "tickets_list", arguments: { scope: "all", limit: 5 } }) as ToolCallResult;
  ensure(!ticketsListAll.isError, "tickets_list scope=all should still work with invalid routing.");
  log(`tickets_list all: ${getContentText(ticketsListAll)}`);

  const ticketsToday = await client.callTool({ name: "tickets_today", arguments: {} }) as ToolCallResult;
  ensure(!ticketsToday.isError, "tickets_today should still work without routing when no assignee filter is used.");
  log(`tickets_today: ${getContentText(ticketsToday)}`);

  const ticketsBacklog = await client.callTool({
    name: "tickets_backlog",
    arguments: { assignee_hint: "IT Abteilung", limit: 5 },
  }) as ToolCallResult;
  ensure(ticketsBacklog.isError === true, "tickets_backlog should fail cleanly with invalid routing.");
  const backlogText = getContentText(ticketsBacklog);
  ensure(
    backlogText.includes(invalidRoutingPath) || backlogText.toLowerCase().includes("assignee routing file"),
    "tickets_backlog error should mention the routing file problem.",
  );
  log(`tickets_backlog invalid-routing: ${backlogText}`);

  const ticketsNext = await client.callTool({ name: "tickets_next", arguments: {} }) as ToolCallResult;
  ensure(!ticketsNext.isError, "tickets_next should still work without routing when no assignee filter is used.");
  log(`tickets_next: ${getContentText(ticketsNext)}`);

  const assigneesList = await client.callTool({ name: "assignees_list", arguments: {} }) as ToolCallResult;
  ensure(assigneesList.isError === true, "assignees_list should fail cleanly with invalid routing.");
  const assigneesText = getContentText(assigneesList);
  ensure(
    assigneesText.includes(invalidRoutingPath) || assigneesText.toLowerCase().includes("assignee routing file"),
    "assignees_list error should mention the routing file problem.",
  );
  log(`assignees_list invalid-routing: ${assigneesText}`);

  const created = await client.callTool({
    name: "tickets_create",
    arguments: {
      external_ref: `host-invalid-routing-${Date.now()}`,
      assignee_hint: "IT Abteilung",
      title: "Invalid routing smoke ticket",
      description: "This call should fail cleanly because the routing file is missing.",
    },
  }) as ToolCallResult;
  ensure(created.isError === true, "tickets_create should fail cleanly with invalid routing.");
  const createdText = getContentText(created);
  ensure(
    createdText.includes(invalidRoutingPath) || createdText.toLowerCase().includes("assignee routing file"),
    "tickets_create error should mention the routing file problem.",
  );
  log(`tickets_create invalid-routing: ${createdText}`);

  const healthAfterErrors = await client.callTool({ name: "health", arguments: {} }) as ToolCallResult;
  ensure(!healthAfterErrors.isError, "health should still work after invalid routing errors.");
  log(`health after invalid-routing errors: ${getContentText(healthAfterErrors)}`);
}

async function main(): Promise<void> {
  const mode = parseMode(process.argv.slice(2));
  const repoRoot = process.cwd();
  const serverEntry = resolvePath(repoRoot, "dist", "src", "index.js");
  const foreignCwd = resolvePath(repoRoot, "..");
  const invalidRoutingPath = resolvePath(repoRoot, "missing", "assignee-routing.json");
  const client = new Client({ name: "todos-mcp-host-smoke", version: "0.1.0" });
  const transport = new StdioClientTransport({
    command: "node",
    args: [serverEntry],
    cwd: foreignCwd,
    env: envStrings(process.env, {
      MCP_STDIO_ENABLED: "true",
      MCP_HTTP_ENABLED: "false",
      ...(mode === "invalid-routing" ? { MCP_ASSIGNEE_ROUTING_PATH: invalidRoutingPath } : {}),
    }),
    stderr: "pipe",
  });

  await client.connect(transport);
  log(`connected: stdio via foreign cwd ${foreignCwd}`);

  try {
    if (mode === "invalid-routing") {
      await runInvalidRoutingSmoke(client, invalidRoutingPath);
      return;
    }

    await runHostSmoke(client);
  } finally {
    await client.close();
  }
}

void main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
