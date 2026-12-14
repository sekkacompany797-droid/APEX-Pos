import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calculateSaleTotals,
  checkoutInputSchema,
  createIdempotencyKey,
} from "../dist/sales.js";

test("sale totals use server-compatible minor-unit rounding and tax", () => {
  assert.deepEqual(
    calculateSaleTotals(
      [
        { unitPrice: 2.5, quantity: 3 },
        { unitPrice: 1.25, quantity: 2 },
      ],
      1,
      700,
    ),
    {
      subtotalCents: 1000,
      discountCents: 100,
      taxableCents: 900,
      taxCents: 63,
      totalCents: 963,
    },
  );
});

test("checkout contracts reject duplicate lines and strip untrusted totals", () => {
  const productId = "64b000000000000000000001";
  const valid = checkoutInputSchema.safeParse({
    idempotencyKey: "a1b2c3d4e5f60718293a4b5c6d7e8f90",
    items: [{ productId, quantity: 0.5 }],
    discountAmount: 0,
    payments: [{ method: "cash", amount: 10 }],
    subtotal: 0,
    total: 0,
  });
  assert.equal(valid.success, true);
  assert.equal("total" in valid.data, false);

  const duplicateLines = checkoutInputSchema.safeParse({
    idempotencyKey: "a1b2c3d4e5f60718293a4b5c6d7e8f90",
    items: [{ productId, quantity: 1 }, { productId, quantity: 2 }],
    payments: [{ method: "cash", amount: 10 }],
  });
  assert.equal(duplicateLines.success, false);
});

test("idempotency keys are unique-format values suitable for retrying a checkout", () => {
  const first = createIdempotencyKey();
  const second = createIdempotencyKey();
  assert.match(first, /^[a-f\d]{32}$/);
  assert.notEqual(first, second);
});
