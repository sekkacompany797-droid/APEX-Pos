import assert from "node:assert/strict";
import { test } from "node:test";
import { loginInputSchema, userInputSchema } from "../dist/auth.js";
import { createInventoryApi, InventoryApiError } from "../dist/inventory-api.js";

test("login normalizes email while preserving the password", () => {
  assert.deepEqual(
    loginInputSchema.parse({ email: "  OWNER@EXAMPLE.TEST ", password: "secure-password" }),
    { email: "owner@example.test", password: "secure-password" },
  );
});

test("new users require a strong password and known permission scopes", () => {
  const input = {
    email: "staff@example.test",
    displayName: "Store Staff",
    password: "a-strong-password",
    permissions: ["inventory:read"],
  };
  assert.equal(userInputSchema.parse(input).role, "staff");
  assert.equal(userInputSchema.safeParse({ ...input, password: "short" }).success, false);
  assert.equal(
    userInputSchema.safeParse({ ...input, permissions: ["system:root"] }).success,
    false,
  );
});

test("shared API client exchanges credentials and does not clear a session on bad credentials", async () => {
  let capturedUrl = "";
  let capturedAuthorization = "";
  let unauthorizedCalls = 0;
  const api = createInventoryApi({
    baseUrl: "https://api.example.test",
    getAccessToken: () => null,
    onUnauthorized: () => { unauthorizedCalls += 1; },
    fetcher: async (input, init) => {
      capturedUrl = String(input);
      capturedAuthorization = new Headers(init?.headers).get("authorization") ?? "";
      return new Response(JSON.stringify({
        error: { code: "invalid_credentials" },
      }), { status: 401, headers: { "content-type": "application/json" } });
    },
  });

  await assert.rejects(
    api.login({ email: "OWNER@example.test", password: "wrong-password" }),
    (error) => error instanceof InventoryApiError && error.status === 401,
  );
  assert.equal(capturedUrl, "https://api.example.test/api/v1/auth/login");
  assert.equal(capturedAuthorization, "");
  assert.equal(unauthorizedCalls, 0);
});
