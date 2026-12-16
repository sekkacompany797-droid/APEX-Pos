import assert from "node:assert/strict";
import { test } from "node:test";
import { Invoice } from "../dist/models/invoice.js";
import { InventoryMovement } from "../dist/models/inventory-movement.js";
import { Sale } from "../dist/models/sale.js";

function uniqueIndex(schema, field) {
  return schema.schema.indexes().find(([fields, options]) => fields[field] === 1 && options.unique);
}

test("sales enforce per-user idempotency and unique invoice references", () => {
  const idempotencyIndex = uniqueIndex(Sale, "idempotencyKey");
  assert.deepEqual(idempotencyIndex?.[0], { actorId: 1, idempotencyKey: 1 });
  assert.ok(uniqueIndex(Sale, "invoiceNumber"));
  assert.ok(uniqueIndex(Invoice, "invoiceNumber"));
  assert.ok(uniqueIndex(Invoice, "saleId"));
});

test("sale stock ledger records retain an invoice and sale reference", () => {
  const schema = InventoryMovement.schema;
  assert.ok(schema.path("saleId"));
  assert.ok(schema.path("invoiceNumber"));
  assert.deepEqual(schema.path("type").options.enum, [
    "stock-in",
    "stock-out",
    "adjustment",
    "sale",
    "sale-return",
    "purchase-return",
    "new-purchase",
    "customer-return",
    "opening-balance",
    "stock-correction-increase",
    "stock-correction-decrease",
    "return-to-supplier",
    "damaged-lost",
  ]);
});
