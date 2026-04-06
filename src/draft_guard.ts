/**
 * Runs mandatory draft endpoints before create, upsert and update mutations.
 */
import type { FirmwareRestClient } from "./rest_client.js";
import type { ParsedFirmwareResponse } from "./types.js";
import { assertNoValidationErrors, assertSuccessfulResponse } from "./response_parser.js";

export async function runDraftCreate(
  client: FirmwareRestClient,
  body: Record<string, unknown>,
): Promise<ParsedFirmwareResponse> {
  const response = await client.post("/todos_mcp/draftCreate", body);
  return assertNoValidationErrors(
    assertSuccessfulResponse(response, "Draft create failed."),
    "Draft create failed.",
  );
}

export async function runDraftUpdate(
  client: FirmwareRestClient,
  body: Record<string, unknown>,
): Promise<ParsedFirmwareResponse> {
  const response = await client.post("/todos_mcp/draftUpdate", body);
  return assertNoValidationErrors(
    assertSuccessfulResponse(response, "Draft update failed."),
    "Draft update failed.",
  );
}
