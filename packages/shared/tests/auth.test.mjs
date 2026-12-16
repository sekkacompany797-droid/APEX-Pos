import assert from "node:assert/strict";
import { test } from "node:test";
import { loginInputSchema, userInputSchema, businessRegistrationSchema, changePasswordSchema } from "../dist/auth.js";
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

test("shared API client preserves 401 invalid_credentials without exposing details", async () => {
  const api = createInventoryApi({
    baseUrl: "https://api.example.test",
    getAccessToken: () => null,
    fetcher: async () => new Response(JSON.stringify({
      error: { code: "invalid_credentials" },
    }), {
      status: 401,
      headers: { "content-type": "application/json" },
    }),
  });

  await assert.rejects(
    api.login({ email: "missing@example.test", password: "synthetic-wrong-password" }),
    (error) =>
      error instanceof InventoryApiError &&
      error.status === 401 &&
      error.code === "invalid_credentials" &&
      error.details === undefined,
  );
});

test("business registration requires confirmation and normalizes account emails", () => {
  const valid = {
    businessName: "QA Business",
    businessType: "Retail",
    businessEmail: "  OWNER-BUSINESS@EXAMPLE.TEST ",
    businessPhone: "123",
    country: "Egypt",
    city: "Cairo",
    businessAddress: "Test address",
    currency: "EGP",
    timeZone: "UTC",
    ownerName: "QA Owner",
    ownerEmail: "  OWNER@EXAMPLE.TEST ",
    password: "a-strong-password",
    confirmPassword: "a-strong-password",
    ownerPhone: "456",
    acceptTerms: true,
  };

  assert.equal(
    businessRegistrationSchema.parse(valid).ownerEmail,
    "owner@example.test",
  );
  assert.equal(
    businessRegistrationSchema.parse(valid).businessEmail,
    "owner-business@example.test",
  );
  assert.equal(
    businessRegistrationSchema.safeParse({ ...valid, confirmPassword: "different-password" }).success,
    false,
  );
  assert.equal(
    businessRegistrationSchema.safeParse({ ...valid, password: "short", confirmPassword: "short" }).success,
    false,
  );
});

test("password change requires matching confirmation", () => {
  assert.equal(
    changePasswordSchema.safeParse({
      currentPassword: "old-password",
      newPassword: "new-password-123",
      confirmPassword: "new-password-123",
    }).success,
    true,
  );
  assert.equal(
    changePasswordSchema.safeParse({
      currentPassword: "old-password",
      newPassword: "new-password-123",
      confirmPassword: "different-password",
    }).success,
    false,
  );
});

test("network failures do not trigger unauthorized logout", async () => {
  let unauthorizedCalls = 0;
  const api = createInventoryApi({
    baseUrl: "https://api.example.test",
    getAccessToken: () => "existing-valid-token",
    onUnauthorized: () => { unauthorizedCalls += 1; },
    fetcher: async () => {
      throw new TypeError("offline");
    },
  });

  await assert.rejects(
    api.currentUser(),
    (error) =>
      error instanceof InventoryApiError &&
      error.status === 0 &&
      error.code === "network_error",
  );
  assert.equal(unauthorizedCalls, 0);
});

for (const status of [403, 500, 503]) {
  test(`HTTP ${status} does not trigger unauthorized logout`, async () => {
    let unauthorizedCalls = 0;
    const api = createInventoryApi({
      baseUrl: "https://api.example.test",
      getAccessToken: () => "existing-valid-token",
      onUnauthorized: () => { unauthorizedCalls += 1; },
      fetcher: async () => new Response(JSON.stringify({
        error: { code: status === 403 ? "permission_denied" : "temporarily_unavailable" },
      }), {
        status,
        headers: { "content-type": "application/json" },
      }),
    });

    await assert.rejects(api.currentUser());
    assert.equal(unauthorizedCalls, 0);
  });
}
