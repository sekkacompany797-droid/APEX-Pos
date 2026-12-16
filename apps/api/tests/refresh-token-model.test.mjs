import assert from "node:assert/strict";
import { test } from "node:test";
import { RefreshToken } from "../dist/models/refresh-token.js";

test("refresh tokens include rotation family and revocation reasons", () => {
  const schema = RefreshToken.schema;
  assert.ok(schema.path("familyId"));
  assert.ok(schema.path("replacedByTokenHash"));
  assert.ok(schema.path("revokedReason"));
  assert.deepEqual(schema.path("revokedReason").options.enum, [
    "logout",
    "password-change",
    "reuse-detected",
  ]);
});
