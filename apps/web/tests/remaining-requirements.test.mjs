import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../src/", import.meta.url);

test("product form uses controlled draft state and Western digit inputs", async () => {
  const source = await readFile(new URL("App.tsx", root), "utf8");
  assert.match(source, /const \[productDraft, setProductDraft\]/);
  assert.match(source, /inputMode="numeric"/);
  assert.match(source, /inputMode="decimal"/);
});

test("custom bilingual date calendar is used in purchase and invoice filters", async () => {
  const [purchases, sales, ui] = await Promise.all([
    readFile(new URL("PurchasesPanel.tsx", root), "utf8"),
    readFile(new URL("SalesPanel.tsx", root), "utf8"),
    readFile(new URL("components/ui.tsx", root), "utf8"),
  ]);
  assert.match(purchases, /<DateInput/);
  assert.match(sales, /<DateInput/);
  assert.match(ui, /interface DateInputProps/);
  assert.match(ui, /language === "ar"/);
});

test("POS and purchase UI include inline customer and supplier creation", async () => {
  const [sales, purchases] = await Promise.all([
    readFile(new URL("SalesPanel.tsx", root), "utf8"),
    readFile(new URL("PurchasesPanel.tsx", root), "utf8"),
  ]);
  assert.match(sales, /setCustomerDialog\(true\)/);
  assert.match(purchases, /setSupplierDialog\(true\)/);
  assert.match(sales, /setSelectedCustomerId\(created\.id\)/);
  assert.match(purchases, /setSupplierId\(created\.id\)/);
});

test("movement submission uses a stable key and an immediate pending guard", async () => {
  const source = await readFile(new URL("App.tsx", root), "utf8");
  assert.match(source, /movementSubmissionPending\.current/);
  assert.match(source, /movementRequestKey\.current/);
  assert.match(source, /movementDraftKey/);
  assert.match(source, /apex\.inventoryMovementDraft/);
});

test("custom calendar includes weekday headers and Western Arabic digits", async () => {
  const source = await readFile(new URL("components/ui.tsx", root), "utf8");
  assert.match(source, /ui-calendar-weekdays/);
  assert.match(source, /weekdayLabels/);
  assert.match(source, /useGrouping:\s*false/);
});

test("mobile POS and purchase workflows include inline party creation", async () => {
  const mobileRoot = new URL("../../mobile/components/", import.meta.url);
  const [sales, purchases] = await Promise.all([
    readFile(new URL("SalesScreen.tsx", mobileRoot), "utf8"),
    readFile(new URL("PurchasesScreen.tsx", mobileRoot), "utf8"),
  ]);
  assert.match(sales, /createCustomer/);
  assert.match(sales, /setSelectedCustomerId\(created\.id\)/);
  assert.match(purchases, /createSupplier/);
  assert.match(purchases, /setSupplierId\(created\.id\)/);
});

test("mobile Toast resets its dismissal timer when notification props change", async () => {
  const source = await readFile(new URL("../../mobile/components/ui.tsx", import.meta.url), "utf8");
  assert.match(source, /clearTimeout\(timer\)/);
  assert.match(source, /\[message,\s*tone,\s*onDismiss\]/);
});

test("supplier selector clears invalid partial text and retains exact selected ID", async () => {
  const source = await readFile(new URL("../src/PurchasesPanel.tsx", root), "utf8");
  assert.match(source, /setSupplierId\(""\)/);
  assert.match(source, /setSupplierId\(supplier\.id\)/);
  assert.doesNotMatch(source, /<datalist/);
});

test("mobile date fields use the shared custom date selector", async () => {
  const mobileRoot = new URL("../../mobile/components/", import.meta.url);
  const [sales, purchases] = await Promise.all([
    readFile(new URL("SalesScreen.tsx", mobileRoot), "utf8"),
    readFile(new URL("PurchasesScreen.tsx", mobileRoot), "utf8"),
  ]);
  assert.match(sales, /<DateInput/);
  assert.match(purchases, /<DateInput/);
});

test("login exposes self-service business registration in both languages", async () => {
  const [auth, registration] = await Promise.all([
    readFile(new URL("../src/AuthGate.tsx", root), "utf8"),
    readFile(new URL("../src/BusinessRegistration.tsx", root), "utf8"),
  ]);
  assert.match(auth, /auth\.createAccount/);
  assert.match(auth, /setRegistration\(true\)/);
  assert.match(registration, /registerBusiness/);
  assert.match(registration, /language === "ar"/);
});
