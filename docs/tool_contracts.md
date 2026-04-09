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
- `ASSIGNEE_UNASSIGNED_NOT_CONFIGURED` means an unassigned write request needs
  `MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID`

## MCP Input Shape

- Hybrid request style:
  - top-level identifiers: `external_ref`, `id`, `nr`
  - assignee-capable write tools accept `assignee_hint`
  - write tools prefer helper fields over guessed REST payload keys
  - REST-specific fields in `payload`
  - additional top-level fields are forwarded for pragmatic compatibility
- `tickets_create` should preferably receive an explicit `external_ref`
  from the caller; if it is omitted, the MCP server generates one automatically
  and uses it for create validation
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
- `assignee_hint` also accepts unassigned phrases such as `Ohne Zuweisung` or
  `unassigned`; those are routed to `MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID`
  instead of creating a truly ownerless ticket
- `tickets_today` is the deadline-aware overview tool:
  - default scope: open tickets that are overdue, due today or due within the
    next `3` days
  - optional filters:
    - `days_ahead`
    - `owner_id`
    - `assignee_hint`
- `tickets_backlog` is the assignee-specific open backlog tool:
  - required filters:
    - `owner_id`
    - or `assignee_hint`
  - default scope: all open tickets for exactly one resolved responsible
  - ordering:
    - tickets with deadline by earliest deadline first
    - tickets without deadline afterwards by `nr`
- `tickets_next` is the next-task suggestion tool:
  - default scope: one next open ticket per responsible person
  - optional filters:
    - `after_days`
    - `owner_id`
    - `assignee_hint`
  - prefers the first open ticket with a deadline after the today window
  - falls back to open tickets without deadline only when no later deadline
    exists for that person
- `tickets_list` is the status-aware overview tool:
  - use no `status` for the current open-ticket list
  - use `scope: "all"` for a merged list across open and closed statuses
  - supported documented active statuses:
    - `neu`
    - `in_bearbeitung`
    - `wartet`
- `tickets_get` accepts:
  - `full_description`
  - `full_text`
  - `full_note`
  to include the full task note in the model-facing text output instead of the
  shortened default summary
- `tickets_search` is keyword/content search only
- `attachments_upload` should prefer:
  - `filename`
  - `mime_type`
  - `content_base64`
  - or `content_type` + `content`
- Common German and English status values are normalized centrally:
  - `neu` / `new`
  - `open` / `offen` / `active` / `opened` -> `neu` for `tickets_create`,
    `tickets_upsert` and `tickets_update` only
  - `in_bearbeitung` / `in progress`
  - `wartet` / `waiting`
  - `abgebrochen` / `cancelled`
  - `erledigt` / `done` / `completed`
- Closing a ticket as `erledigt` requires `abschlussnotiz` or `close_note`
- `tickets_set_status` keeps `open/offen` ambiguous on purpose; use an explicit
  target status there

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

- `tickets_create` prefers validating the new ticket via `external_ref`
- if the immediate validation lookup still reports a not-found style lookup
  error, the MCP server retries the read briefly before failing the tool call
- mutation responses may include:
  - `generated_external_ref`
  - `validation_retries_used`
