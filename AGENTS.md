# MCP Integration Workspace Guard

## Purpose
- This folder is prepared so it can be moved out of the Firmware repo and used
  as the root of a standalone MCP server project.
- The target system is a Todos MCP server that talks only to the Firmware REST
  API at `https://kasse.scoobu.org/REST/api.php`.

## Working Rules
- Build the MCP server as a separate Node.js + TypeScript project.
- Use MCP over STDIO.
- Do not access the Firmware database directly.
- Do not bypass the REST layer with custom HTTP endpoints.
- All reads and writes must go through `todos/*` and `todos_mcp/*`.

## REST Contract
- Base URL default: `https://kasse.scoobu.org/REST/api.php`
- Authentication header: `X-API-Key`
- Expected envelope fields:
  - `success`
  - `code`
  - `message`
  - `data`
  - `warnings`
  - `errors`
  - `meta`

## Tool Rules
- Required identifier priority:
  - `external_ref`
  - `id`
  - `nr`
- Drafts are mandatory before:
  - `tickets_create`
  - `tickets_upsert`
  - `tickets_update`
- Use:
  - `todos_mcp/draftCreate` before create or upsert
  - `todos_mcp/draftUpdate` before update
- Do not invent draft calls for:
  - comments
  - status changes
  - assignments
  - attachment operations

## Validation Rules
- Treat `errors` as blocking failures.
- Treat `warnings` as advisory signals unless the calling workflow explicitly
  decides to stop.
- After every mutation, read the ticket again and validate the returned state.
- Prefer attachment upload via JSON with:
  - `filename`
  - `mime_type`
  - `content_base64`

## Delivery Rules
- Keep the codebase easy to hand over to a new Codex session.
- Document each source file with a short, useful header comment.
- Keep README, env example, tool mapping and smoke tests aligned.
- Include smoke-test examples for read and write flows before closing work.
