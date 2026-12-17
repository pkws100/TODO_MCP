# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Changed

- Licensed under `AGPL-3.0-or-later`. Added `LICENSE` and the SPDX identifier in
  `package.json`. The repository previously had no license.

## [1.0.0] - 2026-04-06

### Release Summary

This is the first stable release of the standalone Firmware Todos MCP server.
It freezes the current tested product state as a local-first `v1.0.0`
baseline.

### Highlights

- Complete MCP surface with 21 tools plus the `ticket_workflow` prompt
- Local `STDIO` transport for Claude Desktop, LM Studio and similar hosts
- Optional authenticated `Streamable HTTP` transport for LAN and server use
- Docker and Docker Compose runtime for HTTP deployments
- Status-aware ticket overviews through `tickets_list`
- Assignee-specific open-ticket backlogs through `tickets_backlog`
- Assignee discovery and routing through `assignees_list`
- Mandatory draft validation for create, upsert and update
- Post-mutation ticket re-read and validation across write tools
- Model-friendly read summaries in tool `content`
- LLM-friendly write helper fields for create, update, assignment, comments,
  status changes and attachments
- German and English field/status normalization for common prompts
- Host robustness fixes for foreign working directories and
  `MCP_ASSIGNEE_ROUTING_PATH`

### Included Capability Set

- Read flows:
  - health, deadline-aware ticket views, assignee backlog views, ticket
    listing, ticket search, details, analysis, activity, customer search,
    attachment listing
- Write flows:
  - create, upsert, update, assign, add comment, upload attachment, delete
    attachment, download attachment as base64, set status
- Host documentation:
  - Claude Desktop
  - LM Studio
  - ChatGPT status and limitations
  - Docker / Compose

### Validation Status

The `v1.0.0` baseline was revalidated against the current live target using the
`SAND_BOX` API key with:

- `npm run check`
- `npm run build`
- `npm run smoke:read`
- `npm run smoke:write`
- `npm run smoke:mcp:stdio`
- `npm run smoke:mcp:http`
- `npm run smoke:mcp:host`
- `npm run smoke:mcp:invalid-routing`
- direct MCP write smokes over STDIO and HTTP

### Known Operating Boundaries

- The project remains `private` and is not packaged for npm publishing.
- `dist/` is intentionally not versioned; consumers must run `npm run build`
  before local host integration.
- Live write flows still depend on the target Firmware API's business rules,
  including currently required assignee handling and advisory warnings such as
  missing customer linkage.
