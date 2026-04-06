/**
 * Performs the authenticated HTTP health check inside the Docker container.
 */
function normalizeBasePath(value: string | undefined): string {
  const source = value && value.trim().length > 0 ? value.trim() : "/mcp";
  const withLeadingSlash = source.startsWith("/") ? source : `/${source}`;

  return withLeadingSlash.replace(/\/+$/, "") || "/";
}

async function main(): Promise<void> {
  const port = process.env.MCP_HTTP_PORT ?? "8787";
  const basePath = normalizeBasePath(process.env.MCP_HTTP_BASE_PATH);
  const token = process.env.MCP_HTTP_BEARER_TOKEN;

  if (!token) {
    throw new Error("MCP_HTTP_BEARER_TOKEN is required for the Docker health check.");
  }

  const response = await fetch(`http://127.0.0.1:${port}${basePath}/health`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error(`Health endpoint returned HTTP ${response.status}.`);
  }
}

void main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
