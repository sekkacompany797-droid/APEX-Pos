import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  calculatePurchaseTotals,
  calculateWeightedCostCents,
  purchaseInputSchema,
  supplierPaymentInputSchema,
} from "@apex-pos/shared";
import { InventoryMovement } from "../dist/models/inventory-movement.js";
import { Purchase, PurchaseSequence } from "../dist/models/purchase.js";
import { SupplierLedgerEntry } from "../dist/models/supplier-ledger-entry.js";

function uniqueIndex(schema, fields) {
  return schema.schema.indexes().find(([keys, options]) =>
    options.unique && Object.keys(fields).every((field) => keys[field] === fields[field]),
  );
}

test("purchase records enforce unique supplier invoices and per-actor idempotency", () => {
  assert.ok(uniqueIndex(Purchase, { supplierId: 1, supplierInvoiceNumber: 1 }));
  assert.ok(uniqueIndex(Purchase, { actorId: 1, idempotencyKey: 1 }));
  assert.ok(uniqueIndex(Purchase, { businessId: 1, purchaseNumber: 1 }));
  assert.ok(uniqueIndex(PurchaseSequence, { businessId: 1, period: 1 }));
});

test("completed purchases record new-purchase movement type", async () => {
  const source = await readFile(new URL("../src/routes/purchases.ts", import.meta.url), "utf8");
  assert.match(source, /type:\s*"new-purchase"/);
  assert.doesNotMatch(source, /type:\s*"stock-in"/);
});

test("supplier payments and inventory movements retain purchase references", () => {
  assert.equal(SupplierLedgerEntry.schema.path("purchaseId").options.ref, "Purchase");
  assert.ok(uniqueIndex(SupplierLedgerEntry, { actorId: 1, idempotencyKey: 1 }));
  assert.equal(InventoryMovement.schema.path("purchaseId").options.ref, "Purchase");
});

test("weighted cost calculation preserves existing cost and received quantity", () => {
  assert.equal(calculateWeightedCostCents(6000, 10, 8000, 5), 6667);
  assert.equal(calculateWeightedCostCents(6000, 0, 8000, 5), 8000);
});

test("purchase totals use integer minor units and reject excessive discounts", () => {
  assert.deepEqual(calculatePurchaseTotals(
    [{ unitCost: 4.25, quantity: 2 }, { unitCost: 1, quantity: 3 }],
    1.5,
    1_000,
  ), {
    subtotalCents: 1_150,
    discountCents: 150,
    taxableCents: 1_000,
    taxCents: 100,
    totalCents: 1_100,
  });
  assert.throws(
    () => calculatePurchaseTotals([{ unitCost: 2, quantity: 1 }], 2.01, 0),
    RangeError,
  );
});

test("purchase and supplier payment contracts reject invalid requests", () => {
  const validPurchase = {
    idempotencyKey: "purchase-idempotency-key-001",
    supplierId: "507f1f77bcf86cd799439011",
    supplierInvoiceNumber: "SUP-1001",
    invoiceDate: "2026-12-13",
    items: [{
      productId: "507f1f77bcf86cd799439012",
      quantity: 2,
      unitCost: 3.5,
    }],
  };
  assert.equal(purchaseInputSchema.safeParse(validPurchase).success, true);
  assert.equal(purchaseInputSchema.safeParse({ ...validPurchase, invoiceDate: "2026-02-30" }).success, false);
  assert.equal(supplierPaymentInputSchema.safeParse({
    idempotencyKey: "payment-idempotency-key-001",
    amount: 0,
    method: "cash",
  }).success, false);
});
