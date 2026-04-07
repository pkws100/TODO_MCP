# Contributing

This repository is meant to stay easy to hand over, easy to review and safe to
run against the Firmware Todos REST API.

## Before You Change Anything

1. Keep the MCP server standalone in Node.js + TypeScript.
2. Use MCP over `STDIO` as the default transport.
3. Do not access the Firmware database directly.
4. Do not add custom endpoints that bypass `todos/*` or `todos_mcp/*`.
5. Preserve the required draft workflow for:
   `tickets_create`, `tickets_upsert` and `tickets_update`.

## Development Expectations

- Keep source files readable and add short header comments when creating new
  files.
- Update `README.md`, `.env.example`, `mcp_reference/TOOL_MAPPING.json` and
  smoke examples when behavior changes.
- Treat REST `errors` as blocking failures.
- Treat REST `warnings` as advisory unless a workflow explicitly wants to stop.
- After every mutation, read the ticket again and validate the returned state.

## Local Validation

Run these checks before opening a pull request:

```bash
npm run check
npm run build
```

When you have valid API credentials and a safe target system, also run the
relevant smoke checks from `README.md`.

## Pull Requests

- Keep pull requests focused.
- Explain what changed, why it changed and how it was validated.
- Call out any environment, routing or REST-contract assumptions.
- Never include real API keys, bearer tokens or customer payloads in commits.
