import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("pricing route has a real source page and a sign-in navigation path", async () => {
  const main = await readFile(new URL("../src/main.tsx", import.meta.url), "utf8");
  const page = await readFile(new URL("../src/PricingPage.tsx", import.meta.url), "utf8");

  assert.match(main, /window\.location\.pathname\s*===\s*"\/pricing"/);
  assert.match(main, /<PricingPage\s*\/>/);
  assert.match(page, /Pricing Plans/);
  assert.match(page, /href="\/"/);
});

test("Vercel rewrites unknown SPA paths to the Vite index", async () => {
  const vercel = JSON.parse(await readFile(new URL("../../../vercel.json", import.meta.url), "utf8"));
  assert.ok(vercel.rewrites.some((rewrite) =>
    rewrite.source === "/(.*)" && rewrite.destination === "/index.html",
  ));
});

test("login keeps an inline alert and maps invalid credentials safely", async () => {
  const authGate = await readFile(new URL("../src/AuthGate.tsx", import.meta.url), "utf8");

  assert.match(authGate, /error\.code\s*===\s*"invalid_credentials"/);
  assert.match(authGate, /role="alert"/);
  assert.match(authGate, /aria-live="polite"/);
  assert.match(authGate, /setSubmitting\(false\)/);
});
