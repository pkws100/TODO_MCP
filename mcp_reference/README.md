# MCP Reference Pack

This folder is the handoff pack for the standalone Todos MCP server workspace.
It is designed to live inside `integration/` and move with that folder into a
new repository.

## Intent

- keep Firmware focused on REST and business logic
- use `integration/` as an exportable root for the standalone MCP project
- reuse the exact Todos REST and Todos MCP endpoint contracts

## Base URL

- `https://kasse.scoobu.org/REST/api.php`

## Use In A New Session

1. Copy the full `integration` folder into a fresh workspace.
2. Start in the new session with:
   - `../AGENTS.md`
   - `../README.md`
   - `NEW_SESSION_BRIEF.txt`
   - `TOOL_MAPPING.json`
   - `templates/PROJECT_TREE.txt`
   - `templates/.env.example`
3. Optional:
   - If you still have access to the Firmware source repo, you can also compare
     against `REST/Beispiele/MCP/Todos_MCP_Server_New_Workspace_Prompt.txt`.

## Recommended Stack

- Node.js
- TypeScript
- MCP over STDIO
- REST access with API key header `X-API-Key`

## Scope

The reference pack covers:

- exportable project structure
- environment variables
- tool to endpoint mapping
- draft guard rules
- starter templates for the new workspace

It intentionally does not embed production secrets.
