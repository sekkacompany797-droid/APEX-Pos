import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import * as Print from "expo-print";
import { inventoryApi } from "../src/inventory-api";
import { getFontFamily, useColors } from "../src/theme";
import { languageController } from "../src/i18n";
import { Button, Card, EmptyState, Input, LoadingIndicator, Select, Toast } from "./ui";

export type BusinessView = "expenses" | "returns" | "reports" | "settings";

export function BusinessScreen({ view }: { view: BusinessView }) {
  const { t } = useTranslation();
  const colors = useColors();
  const language = languageController.getLanguage();
  const [tab, setTab] = useState(view);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [advanced, setAdvanced] = useState<any>(null);
  const [salesReturns, setSalesReturns] = useState<any[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [categories, setCategories] = useState<Array<{ id: string; name: { en: string; ar: string }; active: boolean }>>([]);
  const [categoryName, setCategoryName] = useState("");
  const [invoiceId, setInvoiceId] = useState("");
  const [purchaseId, setPurchaseId] = useState("");
  const [returnProductId, setReturnProductId] = useState("");
  const [returnQuantity, setReturnQuantity] = useState("");
  const [returnReason, setReturnReason] = useState("");

  async function load() {
    setLoading(true);
    try {
      if (tab === "expenses") {
        setCategories(await inventoryApi.listExpenseCategories());
        setExpenses((await inventoryApi.listExpenses({ limit: 50 })).items);
      }
      if (tab === "reports") {
        setSummary(await inventoryApi.getReportSummary());
        setAdvanced(await inventoryApi.getAdvancedReports({ period: "day" }));
      }
      if (tab === "settings") setSettings(await inventoryApi.getSettings());
      if (tab === "returns") {
        setSalesReturns((await inventoryApi.listSalesReturns()).items as any[]);
        setPurchaseReturns((await inventoryApi.listPurchaseReturns()).items as any[]);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : t("inventory.requestFailed"));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { setTab(view); }, [view]);
  useEffect(() => { void load(); }, [tab]);

  async function createCategory() {
    if (!categoryName.trim()) return;
    await inventoryApi.createExpenseCategory({ name: { en: categoryName.trim(), ar: categoryName.trim() }, active: true });
    setCategoryName("");
    await load();
  }
  async function editCategory() {
    if (!categoryId || !categoryName.trim()) return;
    await inventoryApi.updateExpenseCategory(categoryId, { name: { en: categoryName.trim(), ar: categoryName.trim() } });
    await load();
  }
  async function printReturn(title: string, reference: string, reason: string, amount: number, currency: string) {
    await Print.printAsync({
      html: `<html><body><h1>${title}</h1><p>Reference: ${reference}</p><p>Reason: ${reason}</p><p>Amount: ${amount} ${currency}</p></body></html>`,
    });
  }
  async function deactivateCategory() {
    if (!categoryId) return;
    await inventoryApi.deleteExpenseCategory(categoryId);
    setCategoryId("");
    await load();
  }
  async function createExpense() {
    if (!categoryId || !description.trim() || !amount) return;
    try {
      await inventoryApi.createExpense({
        categoryId,
        date: new Date().toISOString().slice(0, 10),
        description,
        amount: Number(amount),
        paymentMethod: "cash",
      });
      setDescription("");
      setAmount("");
      setNotice(t("states.saved"));
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : t("inventory.requestFailed"));
    }
  }

  if (loading) return <LoadingIndicator label={t("states.loading")} />;
  return (
    <ScrollView>
      {notice && <Toast tone="success" message={notice} onDismiss={() => setNotice(null)} />}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
        {(["expenses", "returns", "reports", "settings"] as const).map((item) => (
          <Button key={item} variant={tab === item ? "primary" : "secondary"} onPress={() => setTab(item)}>{item}</Button>
        ))}
      </View>
      {tab === "expenses" && (
        <Card>
          <Text style={{ color: colors.text, fontFamily: getFontFamily(language, "semibold") }}>{t("expenses.title")}</Text>
          <Select
            label={t("expenses.category")}
            value={categoryId}
            onChange={setCategoryId}
            options={categories.filter((category) => category.active).map((category) => ({
              value: category.id,
              label: language === "ar" ? category.name.ar : category.name.en,
            }))}
          />
          <Input label={t("expenses.description")} value={description} onChangeText={setDescription} />
          <Input label={t("expenses.amount")} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
          <Input label={t("expenses.category")} value={categoryName} onChangeText={setCategoryName} />
          <Button variant="secondary" onPress={() => void createCategory()}>{t("actions.add")}</Button>
          <Button variant="secondary" onPress={() => void editCategory()}>{t("actions.save")}</Button>
          <Button variant="danger" onPress={() => void deactivateCategory()}>{t("actions.delete")}</Button>
          <Button onPress={() => void createExpense()}>{t("actions.save")}</Button>
          {expenses.length === 0 ? <EmptyState title={t("states.emptyTitle")} description={t("states.emptyDescription")} /> :
            expenses.map((expense) => <Text key={expense.id} style={{ color: colors.text }}>{expense.description}: {expense.amount} {expense.currency}</Text>)}
        </Card>
      )}
      {tab === "returns" && (
        <Card>
          <Text style={{ color: colors.text }}>{t("returns.title")}</Text>
          <Text style={{ color: colors.textMuted }}>{t("returns.sales")}</Text>
          <Input label={t("returns.invoiceId")} value={invoiceId} onChangeText={setInvoiceId} />
          <Input label={t("returns.productId")} value={returnProductId} onChangeText={setReturnProductId} />
          <Input label={t("returns.quantity")} value={returnQuantity} onChangeText={setReturnQuantity} keyboardType="decimal-pad" />
          <Input label={t("returns.reason")} value={returnReason} onChangeText={setReturnReason} />
          <Button onPress={async () => {
            try {
              await inventoryApi.createSalesReturn({ idempotencyKey: `mobile-sale-${Date.now()}`, invoiceId, items: [{ productId: returnProductId, quantity: Number(returnQuantity) }], restock: true, reason: returnReason });
              setNotice(t("states.saved"));
            } catch (error) { setNotice(error instanceof Error ? error.message : t("inventory.requestFailed")); }
          }}>{t("returns.sales")}</Button>
          <Text style={{ color: colors.textMuted, marginTop: 12 }}>{t("returns.purchases")}</Text>
          <Input label={t("returns.purchaseId")} value={purchaseId} onChangeText={setPurchaseId} />
          <Button onPress={async () => {
            try {
              await inventoryApi.createPurchaseReturn({ idempotencyKey: `mobile-purchase-${Date.now()}`, purchaseId, items: [{ productId: returnProductId, quantity: Number(returnQuantity) }], reason: returnReason });
              setNotice(t("states.saved"));
            } catch (error) { setNotice(error instanceof Error ? error.message : t("inventory.requestFailed")); }
          }}>{t("returns.purchases")}</Button>
          <Text style={{ color: colors.text, marginTop: 12 }}>{t("returns.sales")}</Text>
          {salesReturns.map((row) => (
            <View key={row.id}>
              <Text style={{ color: colors.text }}>{row.invoiceNumber}: {row.reason} — {row.refundAmount} {row.currency}</Text>
              <Button variant="secondary" onPress={() => void printReturn("Sales Return", row.invoiceNumber, row.reason, row.refundAmount, row.currency)}>{t("actions.print")}</Button>
            </View>
          ))}
          <Text style={{ color: colors.text, marginTop: 12 }}>{t("returns.purchases")}</Text>
          {purchaseReturns.map((row) => (
            <View key={row.id}>
              <Text style={{ color: colors.text }}>{row.purchaseNumber}: {row.reason} — {row.refundAmount} {row.currency}</Text>
              <Button variant="secondary" onPress={() => void printReturn("Purchase Return", row.purchaseNumber, row.reason, row.refundAmount, row.currency)}>{t("actions.print")}</Button>
            </View>
          ))}
        </Card>
      )}
      {tab === "reports" && summary && (
        <Card>
          {Object.entries(summary).map(([key, value]) => (
            <Text key={key} style={{ color: colors.text }}>{key}: {String(value)}</Text>
          ))}
          {advanced && (
            <>
              <Text style={{ color: colors.text }}>Sales by period</Text>
              {advanced.salesByPeriod.map((row: any) => <Text key={row.period} style={{ color: colors.text }}>{row.period}: {row.sales} ({row.count})</Text>)}
              <Text style={{ color: colors.text }}>Inventory valuation</Text>
              {advanced.inventory.map((row: any) => <Text key={row.productId} style={{ color: colors.text }}>{row.sku}: {row.quantity} = {row.valuation}</Text>)}
              <Text style={{ color: colors.text }}>Payment methods</Text>
              {advanced.paymentMethods.map((row: any) => <Text key={row.method} style={{ color: colors.text }}>{row.method}: {row.amount}</Text>)}
            </>
          )}
        </Card>
      )}
      {tab === "settings" && settings && (
        <Card>
          <Input label={t("settings.businessName")} value={settings.businessName} onChangeText={(value) => setSettings({ ...settings, businessName: value })} />
          <Input label={t("settings.currency")} value={settings.currency} onChangeText={(value) => setSettings({ ...settings, currency: value.toUpperCase() })} />
          <Input label={t("settings.businessNameAr")} value={settings.businessNameAr ?? ""} onChangeText={(value) => setSettings({ ...settings, businessNameAr: value })} />
          <Input label={t("settings.phone")} value={settings.phone ?? ""} onChangeText={(value) => setSettings({ ...settings, phone: value })} />
          <Input label={t("settings.email")} value={settings.email ?? ""} onChangeText={(value) => setSettings({ ...settings, email: value })} />
          <Input label={t("settings.address")} value={settings.address ?? ""} onChangeText={(value) => setSettings({ ...settings, address: value })} />
          <Input label={t("settings.taxNumber")} value={settings.taxNumber ?? ""} onChangeText={(value) => setSettings({ ...settings, taxNumber: value })} />
          <Input label={t("settings.invoicePrefix")} value={settings.invoicePrefix} onChangeText={(value) => setSettings({ ...settings, invoicePrefix: value })} />
          <Input label={t("settings.purchasePrefix")} value={settings.purchasePrefix} onChangeText={(value) => setSettings({ ...settings, purchasePrefix: value })} />
          <Button onPress={async () => { try { await inventoryApi.updateSettings(settings); setNotice(t("states.saved")); } catch (error) { setNotice(error instanceof Error ? error.message : t("inventory.requestFailed")); } }}>{t("actions.save")}</Button>
        </Card>
      )}
    </ScrollView>
  );
}
