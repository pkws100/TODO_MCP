# Scripts

This folder contains helper scripts for the standalone MCP project.

- `smoke.ts`
  TypeScript smoke runner for read and opt-in write checks against the live REST
  API. Use `npm run smoke:read` for safe connectivity checks and
  `SMOKE_ENABLE_WRITES=true npm run smoke:write` for draft/create/update flows.
