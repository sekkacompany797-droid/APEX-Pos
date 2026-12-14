import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { inventoryApi } from "./inventory-api";
import { Badge, Button, Input, Select, Table, Toast } from "./components";

type Tab = "expenses" | "returns" | "reports" | "settings";

export function BusinessPanel({ view }: { view: Tab }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>(view);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [categories, setCategories] = useState<Array<{ id: string; name: { en: string; ar: string } }>>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [summary, setSummary] = useState<Record<string, number | string> | null>(null);
  const [advanced, setAdvanced] = useState<any>(null);
  const [salesReturns, setSalesReturns] = useState<any[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [expense, setExpense] = useState({ categoryId: "", date: new Date().toISOString().slice(0, 10), description: "", amount: "", paymentMethod: "cash", reference: "" });
  const [saleReturn, setSaleReturn] = useState({ invoiceId: "", productId: "", quantity: "", reason: "", restock: true });
  const [purchaseReturn, setPurchaseReturn] = useState({ purchaseId: "", productId: "", quantity: "", reason: "" });

  async function load() {
    setLoading(true);
    try {
      if (tab === "expenses") {
        setCategories(await inventoryApi.listExpenseCategories());
        setExpenses((await inventoryApi.listExpenses({ limit: 50 })).items);
      } else if (tab === "reports") {
        setSummary(await inventoryApi.getReportSummary());
        setAdvanced(await inventoryApi.getAdvancedReports({ period: "day" }));
      } else if (tab === "returns") {
        setSalesReturns((await inventoryApi.listSalesReturns()).items as any[]);
        setPurchaseReturns((await inventoryApi.listPurchaseReturns()).items as any[]);
      } else if (tab === "settings") {
        setSettings(await inventoryApi.getSettings());
      }
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : t("inventory.requestFailed") });
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { setTab(view); }, [view]);
  useEffect(() => { void load(); }, [tab]);

  async function createCategory(event: FormEvent) {
    event.preventDefault();
    if (!categoryName.trim()) return;
    try {
      await inventoryApi.createExpenseCategory({ name: { en: categoryName.trim(), ar: categoryName.trim() }, active: true });
      setCategoryName("");
      setNotice({ tone: "success", message: t("states.saved") });
      await load();
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : t("inventory.requestFailed") });
    }
  }
  async function editCategory() {
    if (!categoryId || !categoryName.trim()) return;
    try {
      await inventoryApi.updateExpenseCategory(categoryId, { name: { en: categoryName.trim(), ar: categoryName.trim() } });
      setNotice({ tone: "success", message: t("states.saved") });
      await load();
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : t("inventory.requestFailed") });
    }
  }
  async function deactivateCategory() {
    if (!categoryId) return;
    try {
      await inventoryApi.deleteExpenseCategory(categoryId);
      setCategoryId("");
      setNotice({ tone: "success", message: t("states.saved") });
      await load();
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : t("inventory.requestFailed") });
    }
  }
  async function createExpense(event: FormEvent) {
    event.preventDefault();
    if (!expense.categoryId || !expense.description.trim() || !expense.amount) return;
    try {
      await inventoryApi.createExpense({
        categoryId: expense.categoryId,
        date: expense.date,
        description: expense.description,
        amount: Number(expense.amount),
        paymentMethod: expense.paymentMethod as "cash" | "bank-transfer" | "card" | "cheque" | "other",
        reference: expense.reference || undefined,
      });
      setExpense((value) => ({ ...value, description: "", amount: "", reference: "" }));
      setNotice({ tone: "success", message: t("states.saved") });
      await load();
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : t("inventory.requestFailed") });
    }
  }
  async function createSaleReturn(event: FormEvent) {
    event.preventDefault();
    try {
      await inventoryApi.createSalesReturn({
        idempotencyKey: `web-sale-return-${crypto.randomUUID()}`,
        invoiceId: saleReturn.invoiceId,
        items: [{ productId: saleReturn.productId, quantity: Number(saleReturn.quantity) }],
        restock: saleReturn.restock,
        reason: saleReturn.reason,
      });
      setNotice({ tone: "success", message: t("states.saved") });
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : t("inventory.requestFailed") });
    }
  }
  async function createPurchaseReturn(event: FormEvent) {
    event.preventDefault();
    try {
      await inventoryApi.createPurchaseReturn({
        idempotencyKey: `web-purchase-return-${crypto.randomUUID()}`,
        purchaseId: purchaseReturn.purchaseId,
        items: [{ productId: purchaseReturn.productId, quantity: Number(purchaseReturn.quantity) }],
        reason: purchaseReturn.reason,
      });
      setNotice({ tone: "success", message: t("states.saved") });
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : t("inventory.requestFailed") });
    }
  }
  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    if (!settings) return;
    try {
      await inventoryApi.updateSettings(settings);
      setNotice({ tone: "success", message: t("states.saved") });
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : t("inventory.requestFailed") });
    }
  }

  if (loading) return <div className="inventory-loading" role="status">{t("states.loading")}</div>;
  return (
    <div>
      {notice && <Toast tone={notice.tone} message={notice.message} onDismiss={() => setNotice(null)} />}
      <nav className="inventory-tabs" aria-label="Business">
        {(["expenses", "returns", "reports", "settings"] as const).map((item) => (
          <button type="button" key={item} className={tab === item ? "inventory-tab active" : "inventory-tab"} onClick={() => setTab(item)}>{item}</button>
        ))}
      </nav>
      {tab === "expenses" && (
        <div className="inventory-grid">
          <form className="inventory-card" onSubmit={createExpense}>
            <h2>{t("expenses.title")}</h2>
            <Select label={t("expenses.category")} value={expense.categoryId} options={categories.map((c) => ({ value: c.id, label: c.name.en }))} onChange={(event) => setExpense((v) => ({ ...v, categoryId: event.target.value }))} />
            <Input label={t("expenses.date")} type="date" value={expense.date} onChange={(event) => setExpense((v) => ({ ...v, date: event.target.value }))} />
            <Input label={t("expenses.description")} value={expense.description} onChange={(event) => setExpense((v) => ({ ...v, description: event.target.value }))} />
            <Input label={t("expenses.amount")} type="number" min="0" step="0.01" value={expense.amount} onChange={(event) => setExpense((v) => ({ ...v, amount: event.target.value }))} />
            <Select label={t("expenses.paymentMethod")} value={expense.paymentMethod} options={["cash", "bank-transfer", "card", "cheque", "other"].map((value) => ({ value, label: value }))} onChange={(event) => setExpense((v) => ({ ...v, paymentMethod: event.target.value }))} />
            <Input label={t("expenses.reference")} value={expense.reference} onChange={(event) => setExpense((v) => ({ ...v, reference: event.target.value }))} />
            <Button type="submit">{t("actions.save")}</Button>
          </form>
          <form className="inventory-card" onSubmit={createCategory}>
            <h2>{t("expenses.category")}</h2>
            <Select label={t("expenses.category")} value={categoryId} onChange={(event) => setCategoryId(event.target.value)} options={categories.map((category) => ({ value: category.id, label: category.name.en }))} placeholder={t("fields.chooseOption")} />
            <Input label={t("expenses.category")} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} />
            <Button type="submit">{t("actions.add")}</Button>
            <Button type="button" variant="secondary" onClick={() => void editCategory()}>{t("actions.save")}</Button>
            <Button type="button" variant="danger" onClick={() => void deactivateCategory()}>{t("actions.delete")}</Button>
          </form>
          <div className="inventory-table-card">
            <Table caption={t("expenses.title")} getRowKey={(row: any) => row.id} columns={[{ key: "date", header: t("expenses.date"), cell: (row: any) => row.date.slice(0, 10) }, { key: "description", header: t("expenses.description"), cell: (row: any) => row.description }, { key: "amount", header: t("expenses.amount"), cell: (row: any) => `${row.amount} ${row.currency}` }]} rows={expenses} />
          </div>
        </div>
      )}
      {tab === "returns" && (
        <div className="inventory-grid">
          <form className="inventory-card" onSubmit={createSaleReturn}>
            <h2>{t("returns.sales")}</h2>
            <Input label={t("returns.invoiceId")} value={saleReturn.invoiceId} onChange={(event) => setSaleReturn((v) => ({ ...v, invoiceId: event.target.value }))} />
            <Input label={t("returns.productId")} value={saleReturn.productId} onChange={(event) => setSaleReturn((v) => ({ ...v, productId: event.target.value }))} />
            <Input label={t("returns.quantity")} type="number" min="0.001" step="0.001" value={saleReturn.quantity} onChange={(event) => setSaleReturn((v) => ({ ...v, quantity: event.target.value }))} />
            <Input label={t("returns.reason")} value={saleReturn.reason} onChange={(event) => setSaleReturn((v) => ({ ...v, reason: event.target.value }))} />
            <label className="inventory-checkbox"><input type="checkbox" checked={saleReturn.restock} onChange={(event) => setSaleReturn((v) => ({ ...v, restock: event.target.checked }))} /><span>{t("returns.restock")}</span></label>
            <Button type="submit">{t("returns.create")}</Button>
          </form>
          <form className="inventory-card" onSubmit={createPurchaseReturn}>
            <h2>{t("returns.purchases")}</h2>
            <Input label={t("returns.purchaseId")} value={purchaseReturn.purchaseId} onChange={(event) => setPurchaseReturn((v) => ({ ...v, purchaseId: event.target.value }))} />
            <Input label={t("returns.productId")} value={purchaseReturn.productId} onChange={(event) => setPurchaseReturn((v) => ({ ...v, productId: event.target.value }))} />
            <Input label={t("returns.quantity")} type="number" min="0.001" step="0.001" value={purchaseReturn.quantity} onChange={(event) => setPurchaseReturn((v) => ({ ...v, quantity: event.target.value }))} />
            <Input label={t("returns.reason")} value={purchaseReturn.reason} onChange={(event) => setPurchaseReturn((v) => ({ ...v, reason: event.target.value }))} />
            <Button type="submit">{t("returns.create")}</Button>
          </form>
        </div>
      )}
      {tab === "returns" && (
        <div className="inventory-grid">
          <section className="inventory-card">
            <h2>{t("returns.sales")}</h2>
            {salesReturns.map((row) => (
              <article key={row.id}>
                <strong>{row.invoiceNumber}</strong>
                <span>{row.reason}</span>
                <span>{row.refundAmount} {row.currency}</span>
                <Button size="sm" variant="secondary" onClick={() => window.print()}>{t("actions.print")}</Button>
              </article>
            ))}
          </section>
          <section className="inventory-card">
            <h2>{t("returns.purchases")}</h2>
            {purchaseReturns.map((row) => (
              <article key={row.id}>
                <strong>{row.purchaseNumber}</strong>
                <span>{row.reason}</span>
                <span>{row.refundAmount} {row.currency}</span>
                <Button size="sm" variant="secondary" onClick={() => window.print()}>{t("actions.print")}</Button>
              </article>
            ))}
          </section>
        </div>
      )}
      {tab === "reports" && summary && (
        <div className="inventory-grid">
          {Object.entries(summary).filter(([key]) => key !== "currency").map(([key, value]) => (
            <div className="inventory-card" key={key}><Badge tone="neutral">{key}</Badge><h2>{String(value)} {typeof value === "number" ? summary.currency : ""}</h2></div>
          ))}
          {advanced && (
            <>
              <div className="inventory-card"><h2>{t("reports.title")}</h2>
                {advanced.salesByPeriod.map((row: any) => <p key={row.period}>{row.period}: {row.sales} · {row.count}</p>)}
              </div>
              <div className="inventory-card"><h2>Inventory valuation</h2>
                {advanced.inventory.map((row: any) => <p key={row.productId}>{row.sku}: {row.quantity} × {row.cost} = {row.valuation}</p>)}
              </div>
              <div className="inventory-card"><h2>Payment methods</h2>
                {advanced.paymentMethods.map((row: any) => <p key={row.method}>{row.method}: {row.amount}</p>)}
              </div>
            </>
          )}
        </div>
      )}
      {tab === "settings" && settings && (
        <form className="inventory-card" onSubmit={saveSettings}>
          <h2>{t("settings.title")}</h2>
          <Input label={t("settings.businessName")} value={settings.businessName} onChange={(event) => setSettings({ ...settings, businessName: event.target.value })} />
          <Input label={t("settings.businessNameAr")} value={settings.businessNameAr ?? ""} onChange={(event) => setSettings({ ...settings, businessNameAr: event.target.value })} />
          <Input label={t("settings.currency")} value={settings.currency} onChange={(event) => setSettings({ ...settings, currency: event.target.value.toUpperCase() })} />
          <Input label={t("settings.taxRate")} type="number" value={String(settings.taxRateBps)} onChange={(event) => setSettings({ ...settings, taxRateBps: Number(event.target.value) })} />
          <Input label={t("settings.phone")} value={settings.phone ?? ""} onChange={(event) => setSettings({ ...settings, phone: event.target.value })} />
          <Input label={t("settings.email")} value={settings.email ?? ""} onChange={(event) => setSettings({ ...settings, email: event.target.value })} />
          <Input label={t("settings.address")} value={settings.address ?? ""} onChange={(event) => setSettings({ ...settings, address: event.target.value })} />
          <Input label={t("settings.taxNumber")} value={settings.taxNumber ?? ""} onChange={(event) => setSettings({ ...settings, taxNumber: event.target.value })} />
          <Input label={t("settings.invoicePrefix")} value={settings.invoicePrefix} onChange={(event) => setSettings({ ...settings, invoicePrefix: event.target.value })} />
          <Input label={t("settings.purchasePrefix")} value={settings.purchasePrefix} onChange={(event) => setSettings({ ...settings, purchasePrefix: event.target.value })} />
          <Select label={t("settings.language")} value={settings.language} onChange={(event) => setSettings({ ...settings, language: event.target.value })} options={[{ value: "en", label: "English" }, { value: "ar", label: "العربية" }]} />
          <Button type="submit">{t("actions.save")}</Button>
        </form>
      )}
    </div>
  );
}
