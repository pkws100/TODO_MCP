# Support

Use this file as the customer-facing starting point when something goes wrong
with the MCP server or when a rollout needs help.

## What To Include In A Support Request

- MCP host type, for example ChatGPT, Claude Desktop or LM Studio
- Transport mode: `STDIO` or `HTTP`
- Server version or commit SHA
- Sanitized error message
- Relevant tool name, for example `tickets_create` or `tickets_get`
- Whether the issue happens on every call or only on specific tickets

## Do Not Share

- `FIRMWARE_API_KEY`
- `MCP_HTTP_BEARER_TOKEN`
- Raw customer attachments
- Sensitive ticket contents unless they are anonymized first

## First Checks

1. Verify `.env` values, especially `FIRMWARE_BASE_URL` and `FIRMWARE_API_KEY`.
2. Run `npm run build` to confirm the project still compiles locally.
3. Run `npm run smoke:read` when you have valid credentials for the target
   system.
4. If HTTP is enabled, verify the bearer token and base path configuration.
5. Confirm that assignee routing still points to the expected
   `config/assignee-routing.json` file or approved custom override.

## Escalation Notes

- Read-only failures usually point to API connectivity, credentials or payload
  shape mismatches.
- Write failures often come from missing draft preparation, missing assignee
  data or live REST validation rules.
- If a mutation looks successful, always re-read the ticket and compare the
  returned state before closing the incident.
