# Firmware Todos MCP Server

This repository contains a complete standalone MCP server for the Firmware
Todos REST API. It runs over STDIO, uses only `todos/*` and `todos_mcp/*`,
enforces the required draft workflow for create/upsert/update, and validates
ticket state again after every mutation.

Current release: `v1.0.0`

Release notes for this baseline live in [CHANGELOG.md](/c:/TODO_MCP/CHANGELOG.md).

The server now supports two transport modes:

- local `STDIO` for Claude Desktop, LM Studio and similar MCP hosts
- optional authenticated `Streamable HTTP` for localhost, LAN and controlled
  reverse-proxy / Internet scenarios

## Quick Start For Customers

Use this path when you want to clone the repository and connect your own MCP
host to the Firmware ticket system quickly:

1. Clone the repository and enter the project folder.
2. Copy `.env.example` to `.env`.
3. Set `FIRMWARE_API_KEY` for your own Firmware REST deployment.
4. Run `npm install`.
5. Run `npm run build`.
6. Use either `npm run start` for local `STDIO` hosts or enable the optional
   HTTP transport in `.env`.

Minimal local setup:

```bash
copy .env.example .env
npm install
npm run build
npm run start
```

For customer rollouts, start with the local `STDIO` transport first. Move to
HTTP only when the target host or network layout really needs it.

## REST Target

- Base URL env var: `FIRMWARE_BASE_URL`
- Base URL default: `https://kasse.scoobu.org/REST/api.php`
- Authentication header: `X-API-Key`
- Allowed endpoint families:
  - `todos/*`
  - `todos_mcp/*`

## Implemented MCP Surface

### Tools

- `health`
- `assignees_list`
- `tickets_today`
- `tickets_backlog`
- `tickets_next`
- `tickets_list`
- `tickets_search`
- `tickets_analyze`
- `tickets_get`
- `tickets_create`
- `tickets_upsert`
- `tickets_update`
- `tickets_set_status`
- `tickets_assign`
- `tickets_add_comment`
- `tickets_activity`
- `customers_search`
- `attachments_list`
- `attachments_upload`
- `attachments_delete`
- `attachments_download_base64`

### Prompt

- `ticket_workflow`
  Provides a safe, reusable instruction flow for identifier resolution, draft
  validation, mutation, warning/error handling and post-mutation re-read.

## Search vs Today vs Backlog vs Next vs List

- Use `tickets_today` for deadline-focused questions like `Was haben wir heute zu tun?`,
  `Was ist heute faellig?` or `What is due today?`.
- `tickets_today` returns open tickets that are overdue, due today or due
  within the next `3` days, and it can be narrowed with `assignee_hint` or
  `owner_id`.
- Use `tickets_backlog` for questions like `Welche offenen Tickets hat Herr Pittroff?`,
  `Welche offenen Tickets liegen fuer IT an?` or `Show the open backlog for IT.`.
- `tickets_backlog` returns the full open backlog for one filtered assignee,
  team or department and sorts by deadline first, then by ticket number for
  entries without deadline.
- Use `tickets_next` for questions like `Was ist das naechste Ticket?`,
  `Wer kann als naechstes was machen?` or `What should we do next?`.
- `tickets_next` returns one next open ticket per responsible person by
  default, or one next ticket for a filtered assignee when `assignee_hint` or
  `owner_id` is set.
- Use `tickets_list` for open-ticket overviews, status-based listing and
  questions like `Welche Tickets sind offen?`.
- Use `tickets_list` with `scope: "all"` for questions like `Zeig mir alle Tickets.`
- Use `tickets_get` with `full_description: true` when the user explicitly asks
  for the complete task text or full note of one ticket.
- Use `tickets_search` only for keyword, title or content search.
- Use `assignees_list` when the user asks for available responsibles or names a
  team instead of a numeric `hauptverantwortlicher`.
- Do not treat `offen`, `open`, `heute` or `today` as literal search terms when
  the user is asking for ticket state or deadlines.

## Input Model

The server uses a hybrid tool input style:

- Common identifier fields live at the top level:
  - `external_ref`
  - `id`
  - `nr`
- Write tools now prefer explicit helper fields over guessed REST keys:
  - ticket write tools: `title`, `description`, `note`, `internal_note`,
    `deadline`, `customer_id`, `status`, `assignee_hint`
  - status changes: `status`, `abschlussnotiz`, `close_note`,
    `completion_note`
  - assignment: `owner_id`, `participant_ids`, `assignee_hint`
  - comments: `comment`, `note`, `message`
  - attachment upload: `filename`, `mime_type`, `content_base64`, `content`,
    `content_type`
  - attachment delete/download: `attachment_id`
- REST-specific fields can still be sent in `payload`.
- Assignee-capable write tools also accept `assignee_hint` for person, team or
  department phrases such as `IT Abteilung`.
- For `tickets_create`, `external_ref` is recommended. If it is missing, the
  MCP server now generates one automatically so the post-create validation can
  re-read the new ticket reliably.
- `assignee_hint` values like `Ohne Zuweisung` or `unassigned` do not create a
  truly ownerless ticket. They route to `MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID`
  because the current Firmware REST API still requires `hauptverantwortlicher`.
- German and English helper names are normalized onto the canonical Firmware
  REST fields before the HTTP call is sent.
- Additional top-level fields are also forwarded to the REST layer for
  pragmatic compatibility when the Firmware field catalog grows.

Identifier priority is always:

1. `external_ref`
2. `id`
3. `nr`

Status helper values are normalized centrally for common German and English
variants:

- `neu` / `new`
- `open` / `offen` / `active` / `opened` -> `neu` for `tickets_create`,
  `tickets_upsert` and `tickets_update` only, whether the value is sent as the
  top-level helper `status` or inside `payload.status`
- `in_bearbeitung` / `in progress`
- `wartet` / `waiting`
- `abgebrochen` / `cancelled`
- `erledigt` / `done` / `completed`

When closing a ticket as `erledigt` / `done`, the MCP layer requires
`abschlussnotiz` or `close_note`.
For `tickets_set_status`, `open/offen` remains intentionally ambiguous and is
not accepted as a target status.

Natural-language examples that should now map cleanly through the helper layer:

- `Erstelle ein Ticket fuer die IT Abteilung, dass meine Kasse einen schwarzen Bildschirm zeigt.`
- `Erstelle ein Ticket fuer Herr Pittroff mit Status Open und bitte um Rueckmeldung.`
- `Was haben wir heute zu tun?`
- `Was liegt heute fuer die IT Abteilung an?`
- `Welche offenen Tickets hat Herr Pittroff?`
- `Was ist das naechste Ticket?`
- `Wer hat als naechstes was zu tun?`
- `Zeig mir alle Tickets.`
- `Zeig mir die komplette Aufgabe von Ticket 58.`
- `Markiere Ticket 99 als erledigt und fuege eine Abschlussnotiz hinzu.`
- `Create a ticket for IT: the cash register shows a black screen.`
- `What is due today for IT?`
- `What should we do next?`
- `Mark ticket 99 as done and include a closing note.`

## Draft Rules

Mandatory draft steps:

- `tickets_create` -> `todos_mcp/draftCreate` before `/todos/create`
- `tickets_upsert` -> `todos_mcp/draftCreate` before `/todos/upsert`
- `tickets_update` -> `todos_mcp/draftUpdate` before `/todos/update`

No draft step is invented for:

- `tickets_set_status`
- `tickets_assign`
- `tickets_add_comment`
- `attachments_upload`
- `attachments_delete`

## Setup

1. Copy `.env.example` to `.env`
2. Set the REST target in `.env`:

```dotenv
FIRMWARE_BASE_URL=https://kasse.scoobu.org/REST/api.php
FIRMWARE_API_KEY=CHANGE_ME
```

3. Replace `FIRMWARE_API_KEY` with a valid key for that REST deployment.
4. Optional: replace `FIRMWARE_BASE_URL` when you want the server to talk to a
   different compatible Todos REST API. If you omit the variable entirely, the
   server falls back to `https://kasse.scoobu.org/REST/api.php`.
5. Install dependencies:

```bash
npm install
```

6. Build the distributable output:

```bash
npm run build
```

7. Start the MCP server:

```bash
npm run start
```

For local development you can still use:

```bash
npm run dev
```

## Environment Variables

- `FIRMWARE_BASE_URL`
  Defaults to `https://kasse.scoobu.org/REST/api.php` and can be replaced with
  any compatible Todos REST API URL.
- `FIRMWARE_API_KEY`
  Required API key for the selected `FIRMWARE_BASE_URL`.
- `FIRMWARE_TIMEOUT_MS`
- `MCP_SERVER_NAME`
- `LOG_LEVEL`
- `MCP_STDIO_ENABLED`
  Defaults to `true` and keeps the local STDIO transport active.
- `MCP_HTTP_ENABLED`
  Defaults to `false`. When enabled, the server also opens an authenticated
  Streamable HTTP endpoint.
- `MCP_HTTP_HOST`
  Defaults to `127.0.0.1`. Use `0.0.0.0` only when you intentionally want LAN
  or reverse-proxy reachability.
- `MCP_HTTP_PORT`
  Defaults to `8787`.
- `MCP_HTTP_BASE_PATH`
  Defaults to `/mcp`.
- `MCP_HTTP_BEARER_TOKEN`
  Required whenever `MCP_HTTP_ENABLED=true`. This token protects the HTTP MCP
  endpoint and is separate from `FIRMWARE_API_KEY`.
- `MCP_HTTP_ALLOWED_HOSTS`
  Comma-separated host allowlist for the HTTP transport host-header check.
  Defaults to `localhost,127.0.0.1` plus the configured bind host.
- `MCP_HTTP_RELAXED_ACCEPT`
  Defaults to `true`. Appends `text/event-stream` for clients that omit it
  during MCP POST requests (helps OpenWebUI compatibility).
- `MCP_HTTP_REQUEST_LOGGING`
  Defaults to `false`. Logs route, host, method and accept header without
  exposing bearer tokens.
- `MCP_BIND_HOST`
  Optional alias for `MCP_HTTP_HOST`.
- `MCP_PORT`
  Optional alias for `MCP_HTTP_PORT`.
- `MCP_AUTH_TOKEN`
  Optional alias for `MCP_HTTP_BEARER_TOKEN`.
- `MCP_ALLOWED_HOSTS`
  Optional alias for `MCP_HTTP_ALLOWED_HOSTS`.
- `MCP_ASSIGNEE_ROUTING_PATH`
  Path to the MCP-side assignee routing file used for `assignees_list` and
  automatic assignee resolution during create, upsert, update and assign.
- `MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID`
  Optional fallback owner used when create/upsert requests say `Ohne Zuweisung`
  or `unassigned`. This still creates the ticket under a real responsible
  person because the live REST API requires `hauptverantwortlicher`.

See [.env.example](/c:/TODO_MCP/.env.example) for defaults.

The default routing file is checked in at
[config/assignee-routing.json](/c:/TODO_MCP/config/assignee-routing.json).

## Host Integration Guides

- [MCP host overview](/c:/TODO_MCP/docs/mcp-host-overview.md)
- [ChatGPT integration](/c:/TODO_MCP/docs/mcp-chatgpt.md)
- [Claude Desktop integration](/c:/TODO_MCP/docs/mcp-claude-desktop.md)
- [LM Studio integration](/c:/TODO_MCP/docs/mcp-lm-studio.md)
- [Docker and Compose](/c:/TODO_MCP/docs/docker-compose.md)

## Repository Guide

The most important handover files in this repository are:

- `README.md`
  Main setup and operations guide for customers and hosts.
- `.env.example`
  Safe environment template for new installations.
- `mcp_reference/TOOL_MAPPING.json`
  Compact MCP-to-REST mapping for operators and future maintainers.
- `tests/smoke.http`
  Manual smoke examples for read and write flows.
- `CONTRIBUTING.md`
  Rules for safe changes and pull requests.
- `SUPPORT.md`
  Support path and information checklist for customer incidents.
- `.github/workflows/ci.yml`
  Basic GitHub Actions validation for TypeScript integrity and buildability.

## Transport Modes

### STDIO

`STDIO` is the default transport for local MCP hosts. It does not need a port.

### Streamable HTTP

Enable the optional HTTP transport with:

```dotenv
MCP_HTTP_ENABLED=true
MCP_HTTP_HOST=127.0.0.1
MCP_HTTP_PORT=8787
MCP_HTTP_BASE_PATH=/mcp
MCP_HTTP_BEARER_TOKEN=CHANGE_ME
MCP_HTTP_ALLOWED_HOSTS=localhost,127.0.0.1,host.docker.internal,192.168.110.70
MCP_HTTP_RELAXED_ACCEPT=true
MCP_HTTP_REQUEST_LOGGING=true
```

This exposes:

- MCP endpoint: `http://127.0.0.1:8787/mcp`
- HTTP health endpoint: `http://127.0.0.1:8787/mcp/health`

Recommended transport usage:

- OpenWebUI: use `/mcp` (relaxed accept negotiation is enabled by default).
- LM Studio: keep using `/mcp` with bearer auth as before.

Quick curl checks:

```bash
curl -i http://127.0.0.1:8787/mcp -H "Authorization: Bearer CHANGE_ME"
curl -i http://127.0.0.1:8787/mcp \
  -H "Authorization: Bearer CHANGE_ME" \
  -H "Content-Type: application/json" \
  --data '{"jsonrpc":"2.0","id":"1","method":"tools/list","params":{}}'
```

For dedicated HTTP service use, you can disable STDIO explicitly:

```dotenv
MCP_STDIO_ENABLED=false
```

For LAN use, bind consciously to `0.0.0.0` and keep the bearer token enabled.
For Internet use, place the server behind a reverse proxy with TLS.

When starting the built server manually, use:

```bash
node dist/src/index.js
```

## Docker

The repository now also includes a complete Docker runtime for the HTTP
transport. The container defaults are:

- `MCP_STDIO_ENABLED=false`
- `MCP_HTTP_ENABLED=true`
- `MCP_HTTP_HOST=0.0.0.0`
- `MCP_HTTP_PORT=8787`

Quick start:

```bash
copy .env.example .env
docker compose up --build -d
```

Before the first start, set at least `FIRMWARE_API_KEY` and
`MCP_HTTP_BEARER_TOKEN` in `.env`.

The default assignee routing file is now included in the Docker image at
`/app/config/assignee-routing.json`. You only need to override
`MCP_ASSIGNEE_ROUTING_PATH` when you want to use a custom routing file.

Available compose variants:

- `docker-compose.yml`
  Standard LAN-open HTTP service on port `8787`
- `docker-compose.localhost.yml`
  Standalone localhost-only variant bound to `127.0.0.1`
- `docker-compose.reverse-proxy.example.yml`
  Standalone example for reverse-proxy use without direct host publish

The full container guide lives in
[docs/docker-compose.md](/c:/TODO_MCP/docs/docker-compose.md).

## Response Contract

Every tool returns:

- human-readable `content`
- structured `structuredContent`

`structuredContent` always includes at least:

- `ok`
- `code`
- `message`
- `warnings`
- `errors`
- `data`
- `meta`

Mutation tools additionally include:

- `draft` when applicable
- `mutation`
- `validation`
- `ticket`
- `generated_external_ref` when `tickets_create` had to generate one
- `validation_retries_used` for the post-mutation re-read

Firmware `errors` are treated as blocking failures. Firmware `warnings` are
returned as advisory metadata and do not block by default.

## Smoke Tests

Manual HTTP examples live in [tests/smoke.http](/c:/TODO_MCP/tests/smoke.http).
They use the same `baseUrl`/`apiKey` pairing as `.env`, so you can point them at
another deployment by changing both values together. Keep `baseUrl` aligned with
`FIRMWARE_BASE_URL` when you switch targets.

CLI smoke commands:

```bash
npm run smoke:read
SMOKE_ENABLE_WRITES=true SMOKE_HAUPTVERANTWORTLICHER=2 npm run smoke:write
npm run smoke:mcp:stdio
npm run smoke:mcp:http
npm run smoke:mcp:host
npm run smoke:mcp:invalid-routing
```

Full MCP write regression including the unassigned fallback flow:

```bash
SMOKE_ENABLE_WRITES=true SMOKE_HAUPTVERANTWORTLICHER=2 MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID=2 npx tsx scripts/mcp_smoke.ts --transport stdio --mode write
SMOKE_ENABLE_WRITES=true SMOKE_HAUPTVERANTWORTLICHER=2 MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID=2 npx tsx scripts/mcp_smoke.ts --transport http --mode write
```

`smoke:read` now covers the main read endpoints directly against the REST API:
health, open-ticket listing, explicit status listing, ticket search, details,
analysis, activity, dashboard-based assignee source data, customer search and
attachment listing.

`smoke:write` is opt-in and exercises the main write chain directly against the
REST API: draft create, create, upsert, draft update, update, assign,
add comment, attachment upload/download/delete, status change and post-mutation
re-reads. The current live API also requires `hauptverantwortlicher` for
writes, so `SMOKE_HAUPTVERANTWORTLICHER` must point to a valid assignee ID in
the target system. For the MCP unassigned-fallback smoke, also set
`MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID` to the intended triage owner ID.

`smoke:mcp:stdio` and `smoke:mcp:http` verify the built MCP server over both
transports and check that read-tool `content` contains model-friendly summaries
instead of only the raw Firmware API message. They now also verify that
deadline-focused overviews work through `tickets_today`, assignee-specific
open backlogs work through `tickets_backlog`, next-task overviews work through
`tickets_next`, open-ticket overviews work through `tickets_list` instead of
keyword search, and that
`assignees_list` plus `assignee_hint` make department-aware ticket creation
possible. The MCP write smokes also exercise helper-field mapping for comments,
assignment, attachments and closing notes.

`smoke:mcp:host` starts the STDIO server from a foreign working directory to
reproduce Claude Desktop / LM Studio host behavior. `smoke:mcp:invalid-routing`
verifies that a broken `MCP_ASSIGNEE_ROUTING_PATH` now returns clean MCP errors
instead of collapsing the transport.
For full MCP write regression, run the same script directly with write mode:

```bash
SMOKE_ENABLE_WRITES=true SMOKE_HAUPTVERANTWORTLICHER=2 npx tsx scripts/mcp_smoke.ts --transport stdio --mode write
SMOKE_ENABLE_WRITES=true SMOKE_HAUPTVERANTWORTLICHER=2 npx tsx scripts/mcp_smoke.ts --transport http --mode write
```

## Development Notes

- The server is intentionally local-first and not yet optimized for npm
  publishing.
- Logging stays lightweight and local.
- Source files include short header comments to keep handover to a new Codex
  session straightforward.
- GitHub CI intentionally stays credential-free, so live REST smoke tests stay
  manual unless you add repository secrets and a dedicated target system later.
