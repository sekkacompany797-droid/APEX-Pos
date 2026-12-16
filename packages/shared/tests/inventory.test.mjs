import assert from "node:assert/strict";
import test from "node:test";
import {
  inventoryMovementInputSchema,
  productInputSchema,
} from "../dist/inventory.js";
import { createInventoryApi, InventoryApiError } from "../dist/inventory-api.js";

const productInput = {
  sku: "RICE-001",
  barcode: "6221234567890",
  name: { en: "Rice", ar: "أرز" },
  description: { en: "Long grain", ar: "أرز طويل الحبة" },
  categoryId: "",
  purchasePrice: 70,
  salePrice: 90,
  cost: 68,
  unit: "kg",
  lowStockThreshold: 5,
  initialStock: 10,
  initialStockReason: "Opening inventory count",
  status: "active",
};

test("product contract accepts bilingual catalog and opening stock data", () => {
  assert.deepEqual(productInputSchema.parse(productInput), productInput);
});

test("product contract rejects missing Arabic names and negative prices", () => {
  assert.equal(productInputSchema.safeParse({
    ...productInput,
    name: { en: "Rice", ar: "" },
  }).success, false);
  assert.equal(productInputSchema.safeParse({
    ...productInput,
    salePrice: -1,
  }).success, false);
  assert.equal(productInputSchema.safeParse({
    ...productInput,
    salePrice: 1.125,
  }).success, false);
});

test("piece product opening stock and low-stock threshold use whole units", () => {
  assert.equal(productInputSchema.safeParse({
    ...productInput,
    unit: "piece",
    initialStock: 2.5,
  }).success, false);
  assert.equal(productInputSchema.safeParse({
    ...productInput,
    unit: "piece",
    initialStock: 25,
    lowStockThreshold: 3,
  }).success, true);
});

test("stock movements require a reason and a non-negative adjustment count", () => {
  assert.equal(productInputSchema.safeParse({
    ...productInput,
    initialStockReason: "",
  }).success, false);
  assert.equal(inventoryMovementInputSchema.safeParse({
    type: "stock-out",
    quantity: 2,
    reason: "Damaged items",
  }).success, true);
  assert.equal(inventoryMovementInputSchema.safeParse({
    type: "stock-out",
    quantity: 2,
    reason: "",
  }).success, false);
  assert.equal(inventoryMovementInputSchema.safeParse({
    type: "adjustment",
    quantity: -1,
    reason: "Counted stock",
  }).success, false);
});

test("shared API client sends auth and low-stock filters, then validates responses", async () => {
  let capturedUrl = "";
  let capturedAuthorization = "";
  const api = createInventoryApi({
    baseUrl: "https://api.example.test/",
    getAccessToken: () => "signed-access-token",
    fetcher: async (input, init) => {
      capturedUrl = String(input);
      capturedAuthorization = new Headers(init?.headers).get("authorization") ?? "";
      return new Response(JSON.stringify({
        items: [],
        page: 1,
        limit: 20,
        total: 0,
        pages: 0,
      }), { status: 200, headers: { "content-type": "application/json" } });
    },
  });

  const result = await api.listInventory({ search: "Rice", lowStock: true });
  assert.equal(result.items.length, 0);
  assert.match(capturedUrl, /lowStock=true/);
  assert.match(capturedUrl, /search=Rice/);
  assert.equal(capturedAuthorization, "Bearer signed-access-token");
});

test("shared API client preserves structured permission errors", async () => {
  const api = createInventoryApi({
    baseUrl: "https://api.example.test",
    fetcher: async () => new Response(JSON.stringify({
      error: { code: "permission_denied" },
    }), { status: 403, headers: { "content-type": "application/json" } }),
  });

  await assert.rejects(api.listProducts(), (error) =>
    error instanceof InventoryApiError &&
    error.status === 403 &&
    error.code === "permission_denied",
  );
});
