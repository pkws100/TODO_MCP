# Tool Contracts

This document is the human-readable companion to `mcp_reference/TOOL_MAPPING.json`.

## Shared Rules

- Base URL env var: `FIRMWARE_BASE_URL`
- Default base URL: `https://kasse.scoobu.org/REST/api.php`
- Local MCP transport: `STDIO`
- Optional remote MCP transport: authenticated `Streamable HTTP`
- Identifier priority:
  - `external_ref`
  - `id`
  - `nr`
- Blocking failures come from `errors`
- Advisory signals come from `warnings`

## MCP Input Shape

- Hybrid request style:
  - top-level identifiers: `external_ref`, `id`, `nr`
  - assignee-capable write tools accept `assignee_hint`
  - write tools prefer helper fields over guessed REST payload keys
  - REST-specific fields in `payload`
  - additional top-level fields are forwarded for pragmatic compatibility
- Ticket write helper fields:
  - `title`, `description`, `note`, `internal_note`, `deadline`,
    `customer_id`, `status`, `assignee_hint`
- Status helper fields:
  - `status`, `abschlussnotiz`, `close_note`, `completion_note`, `note`
- Assignment helper fields:
  - `owner_id`, `participant_ids`, `assignee_hint`
- Comment helper fields:
  - `comment`, `note`, `message`
- Attachment helper fields:
  - `filename`, `mime_type`, `content_base64`, `content`, `content_type`,
    `attachment_id`
- `assignees_list` exposes available and inferred responsibles for user-facing
  lookup and routing
- `tickets_today` is the deadline-aware overview tool:
  - default scope: open tickets that are overdue, due today or due within the
    next `3` days
  - optional filters:
    - `days_ahead`
    - `owner_id`
    - `assignee_hint`
- `tickets_list` is the status-aware overview tool:
  - use no `status` for the current open-ticket list
  - supported documented active statuses:
    - `neu`
    - `in_bearbeitung`
    - `wartet`
- `tickets_search` is keyword/content search only
- `attachments_upload` should prefer:
  - `filename`
  - `mime_type`
  - `content_base64`
  - or `content_type` + `content`
- Common German and English status values are normalized centrally:
  - `neu` / `new`
  - `in_bearbeitung` / `in progress`
  - `wartet` / `waiting`
  - `abgebrochen` / `cancelled`
  - `erledigt` / `done` / `completed`
- Closing a ticket as `erledigt` requires `abschlussnotiz` or `close_note`

## Draft Required Tools

- `tickets_create` -> `todos_mcp/draftCreate` before `todos/create`
- `tickets_upsert` -> `todos_mcp/draftCreate` before `todos/upsert`
- `tickets_update` -> `todos_mcp/draftUpdate` before `todos/update`
- Draft validations with `level=error` are treated as blocking failures even
  when the REST envelope itself still returns `success=true`

## Non-Draft Mutation Tools

- `tickets_set_status`
- `tickets_assign`
- `tickets_add_comment`
- `attachments_upload`
- `attachments_delete`
- `attachments_download_base64` keeps `mode=base64` fixed and prefers top-level
  `attachment_id`

## Post-Mutation Rule

After every write, reload the ticket and validate the resulting state.
