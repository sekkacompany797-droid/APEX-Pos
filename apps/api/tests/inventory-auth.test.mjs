import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import jwt from "jsonwebtoken";

const secret = "unit-test-secret-that-is-never-used-outside-tests";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = secret;
process.env.MONGODB_URI = "";

const [{ app }, { issueAccessToken, verifyAccessToken }, { hashPassword, verifyPassword }, { User }, { Business }, { tenantContext }] =
  await Promise.all([
    import("../dist/app.js"),
    import("../dist/security/tokens.js"),
    import("../dist/security/password.js"),
    import("../dist/models/user.js"),
    import("../dist/models/business.js"),
    import("../dist/security/tenant-context.js"),
  ]);
let server;
let origin;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not start API readiness test server");
  origin = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
});

test("health reports missing Mongo configuration without exposing values", async () => {
  const response = await fetch(`${origin}/health`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    status: "unavailable",
    database: "not_configured",
    authentication: "ready",
  });
});

test("API routes fail clearly while MongoDB is not configured", async () => {
  const response = await fetch(`${origin}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@example.test", password: "not-a-real-password" }),
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: { code: "database_not_configured" } });
});

test("access tokens require the configured signing context, expiry, and valid claims", () => {
  const user = {
    id: "64b000000000000000000001",
    email: "admin@example.test",
    displayName: "Test Admin",
    role: "admin",
    permissions: ["inventory:read", "users:manage"],
    active: true,
  };
  const token = issueAccessToken(user, secret, 3);
  assert.deepEqual(verifyAccessToken(token, secret), {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: "admin",
    permissions: user.permissions,
    tokenVersion: 3,
    businessId: null,
  });
  assert.equal(verifyAccessToken(token, `${secret}-wrong`), null);

  const expired = jwt.sign(
    {
      email: user.email,
      displayName: user.displayName,
      role: "admin",
      permissions: user.permissions,
      tokenVersion: 3,
    },
    secret,
    {
      algorithm: "HS256",
      subject: user.id,
      issuer: "apex-pos-api",
      audience: "apex-pos-client",
      expiresIn: -1,
    },
  );
  assert.equal(verifyAccessToken(expired, secret), null);
});

test("existing administrator records receive new permissions without a database migration", async () => {
  const { effectivePermissions, isOwnerProtected } = await import("../dist/security/permissions.js");
  const effective = effectivePermissions("admin", ["inventory:read"]);
  assert.ok(effective.includes("sales:read"));
  assert.ok(effective.includes("sales:write"));
  assert.deepEqual(effectivePermissions("staff", ["inventory:read"]), ["inventory:read"]);
  assert.equal(isOwnerProtected("admin", "owner"), true);
  assert.equal(isOwnerProtected("owner", "owner"), false);
  assert.equal(isOwnerProtected("admin", "manager"), false);
});

test("passwords use bcrypt and bootstrap admin uniqueness is backed by a partial index", async () => {
  const password = "test-only-password-123";
  const passwordHash = await hashPassword(password);
  assert.match(passwordHash, /^\$2[aby]\$/);
  assert.equal(await verifyPassword(password, passwordHash), true);
  assert.equal(await verifyPassword("wrong-password", passwordHash), false);

  const bootstrapIndex = User.schema.indexes().find(
    ([fields, options]) => fields.isBootstrapAdmin === 1 && options.unique === true,
  );
  assert.deepEqual(bootstrapIndex?.[1].partialFilterExpression, { isBootstrapAdmin: true });
});

test("business and tenant models define isolated ownership fields", () => {
  assert.ok(Business.schema.path("email"));
  assert.ok(Business.schema.path("ownerUserId"));
  assert.ok(User.schema.path("businessId"));
  assert.ok(User.schema.path("phone"));
  assert.ok(User.schema.path("lastLoginAt"));

  const userRole = User.schema.path("role");
  assert.deepEqual(
    userRole.enumValues,
    ["owner", "admin", "manager", "cashier", "inventory_manager", "staff"],
  );
});

test("tenant context can distinguish separate businesses", () => {
  const outside = tenantContext.getStore();
  assert.equal(outside, undefined);

  const inside = tenantContext.run(
    { businessId: "64b000000000000000000001" },
    () => tenantContext.getStore(),
  );
  assert.deepEqual(inside, { businessId: "64b000000000000000000001" });
  assert.equal(tenantContext.getStore(), undefined);
});

test("public registration creates an owner without privileged role selection", async () => {
  const source = await readFile(new URL("../src/routes/auth.ts", import.meta.url), "utf8");
  assert.match(source, /role:\s*"owner"/);
  assert.match(source, /isBootstrapAdmin:\s*false/);
  assert.match(source, /registrationLimiter/);
  assert.ok(source.includes("auth/register-business"));
});

test("report aggregates include explicit businessId tenant filters", async () => {
  const source = await readFile(new URL("../src/routes/business.ts", import.meta.url), "utf8");
  assert.ok(source.includes('Sale.aggregate([{ $match: { businessId'));
  assert.ok(source.includes('Purchase.aggregate([{ $match: { businessId'));
  assert.ok(source.includes("InventoryMovement.aggregate(["));
  assert.ok(source.includes("{ $match: { businessId } }"));
});

test("access sessions use a sensible eight-hour lifetime", async () => {
  const { accessTokenLifetimeSeconds } = await import("../dist/security/tokens.js");
  assert.equal(accessTokenLifetimeSeconds, 8 * 60 * 60);
});
