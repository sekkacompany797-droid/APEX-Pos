import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import jwt from "jsonwebtoken";

const secret = "unit-test-secret-that-is-never-used-outside-tests";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = secret;
process.env.MONGODB_URI = "";

const [{ app }, { issueAccessToken, verifyAccessToken }, { hashPassword, verifyPassword }, { User }] =
  await Promise.all([
    import("../dist/app.js"),
    import("../dist/security/tokens.js"),
    import("../dist/security/password.js"),
    import("../dist/models/user.js"),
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
  const { effectivePermissions } = await import("../dist/security/permissions.js");
  const effective = effectivePermissions("admin", ["inventory:read"]);
  assert.ok(effective.includes("sales:read"));
  assert.ok(effective.includes("sales:write"));
  assert.deepEqual(effectivePermissions("staff", ["inventory:read"]), ["inventory:read"]);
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
