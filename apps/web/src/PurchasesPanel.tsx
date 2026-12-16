import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  calculatePurchaseTotals,
  createIdempotencyKey,
  fromMinorUnits,
  formatCurrency,
  formatDate,
  formatNumber,
  InventoryApiError,
  toMinorUnits,
  type ProductResponse,
  type PurchaseResponse,
  type SupplierResponse,
} from "@apex-pos/shared";
import { Badge, Button, Card, DateInput, Dialog, EmptyState, Input, LoadingIndicator, Select, Toast } from "./components";
import { inventoryApi } from "./inventory-api";
import { languageController } from "./i18n";
import "./purchases.css";

type PurchaseDraftItem = { product: ProductResponse; quantity: string; unitCost: string };
type PurchaseErrorKey =
  | "purchases.permissionDenied"
  | "purchases.supplierArchived"
  | "purchases.supplierInvoiceExists"
  | "purchases.discountTooLarge"
  | "purchases.paymentExceedsBalance"
  | "purchases.stockConflict"
  | "purchases.productArchived"
  | "purchases.invalidForm"
  | "purchases.requestFailed";

function name(value: { en: string; ar: string }, language: string) {
  return language === "ar" ? value.ar : value.en;
}

function errorKey(error: unknown): PurchaseErrorKey {
  if (error instanceof Error && error.name === "ZodError") return "purchases.invalidForm";
  if (!(error instanceof InventoryApiError)) return "purchases.requestFailed";
  if (error.status === 401 || error.status === 403 || error.code === "permission_denied") return "purchases.permissionDenied";
  if (error.code === "supplier_archived") return "purchases.supplierArchived";
  if (error.code === "supplier_invoice_exists") return "purchases.supplierInvoiceExists";
  if (error.code === "discount_exceeds_subtotal") return "purchases.discountTooLarge";
  if (error.code === "payment_exceeds_balance") return "purchases.paymentExceedsBalance";
  if (error.code === "inventory_changed" || error.code === "payment_conflict") return "purchases.stockConflict";
  if (error.code === "product_archived") return "purchases.productArchived";
  return "purchases.requestFailed";
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function PurchasesPanel() {
  const { t, i18n } = useTranslation();
  const language = languageController.getLanguage();
  const [purchases, setPurchases] = useState<PurchaseResponse[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierResponse[]>([]);
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [currency, setCurrency] = useState("EGP");
  const [selected, setSelected] = useState<PurchaseResponse | null>(null);
  const [search, setSearch] = useState("");
  const [supplierSearch, setSupplierSearch] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(today);
  const [discount, setDiscount] = useState("0");
  const [taxRate, setTaxRate] = useState("0");
  const [items, setItems] = useState<PurchaseDraftItem[]>([]);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "bank-transfer" | "card" | "cheque" | "other">("bank-transfer");
  const [paymentReference, setPaymentReference] = useState("");
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<PurchaseErrorKey | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const purchaseRequest = useRef<{ fingerprint: string; key: string } | null>(null);
  const paymentRequest = useRef<{ fingerprint: string; key: string } | null>(null);
  const [supplierDialog, setSupplierDialog] = useState(false);
  const [supplierSaving, setSupplierSaving] = useState(false);
  const [supplierError, setSupplierError] = useState("");

  const loadPurchases = useCallback(async () => {
    setLoading(true);
    setSupplierError("");
    try {
      const [config, result] = await Promise.all([
        inventoryApi.getPurchaseConfig(),
        inventoryApi.listPurchases({ search: search.trim() || undefined, page, limit: 20 }),
      ]);
      setCurrency(config.currency);
      setPurchases(result.items);
      setPages(result.pages);
    } catch (cause) {
      setSupplierError(cause instanceof Error ? cause.message : "Supplier could not be saved.");
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadPurchases(); }, 250);
    return () => window.clearTimeout(timer);
  }, [i18n.resolvedLanguage, loadPurchases]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void inventoryApi.listPurchaseSuppliers({ search: supplierSearch.trim() || undefined, limit: 20 })
        .then((result) => { if (active) setSuppliers(result.items); })
        .catch((cause: unknown) => { if (active) setError(errorKey(cause)); });
    }, 200);
    return () => { active = false; window.clearTimeout(timer); };
  }, [i18n.resolvedLanguage, supplierSearch]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void inventoryApi.listPurchaseProducts({ search: productSearch.trim() || undefined, limit: 20 })
        .then((result) => { if (active) setProducts(result.items); })
        .catch((cause: unknown) => { if (active) setError(errorKey(cause)); });
    }, 200);
    return () => { active = false; window.clearTimeout(timer); };
  }, [i18n.resolvedLanguage, productSearch]);

  const totals = useMemo(() => {
    const discountAmount = Number(discount);
    const taxPercent = Number(taxRate);
    if (!Number.isFinite(discountAmount) || !Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100) return null;
    try {
      return calculatePurchaseTotals(
        items.map((item) => ({ unitCost: Number(item.unitCost), quantity: Number(item.quantity) })),
        discountAmount,
        Math.round(taxPercent * 100),
      );
    } catch {
      return null;
    }
  }, [discount, items, taxRate]);

  function addProduct(product: ProductResponse) {
    setItems((current) => current.some((item) => item.product.id === product.id)
      ? current.map((item) => item.product.id === product.id
        ? { ...item, quantity: String(Number(item.quantity) + 1) }
        : item)
      : [...current, { product, quantity: "1", unitCost: String(product.purchasePrice) }]);
  }

  function updateItem(productId: string, field: "quantity" | "unitCost", value: string) {
    setItems((current) => current.map((item) => item.product.id === productId ? { ...item, [field]: value } : item));
  }

  async function createSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (supplierSaving) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("supplierName") ?? "").trim();
    const phone = String(form.get("supplierPhone") ?? "").trim();
    if (!name || phone.replace(/\D/g, "").length < 6) {
      setSupplierError("Supplier name and a valid phone number are required.");
      return;
    }
    setSupplierSaving(true);
    setError(null);
    try {
      const activeName = name;
      const created = await inventoryApi.createSupplier({
        name: language === "ar"
          ? { en: "", ar: activeName }
          : { en: activeName, ar: "" },
        phone,
      });
      setSuppliers((current) => [created, ...current]);
      setSupplierId(created.id);
      setSupplierSearch(name);
      setSupplierDialog(false);
      setNotice({ message: t("suppliers.saved"), tone: "success" });
    } catch (cause) {
      setError(errorKey(cause));
    } finally {
      setSupplierSaving(false);
    }
  }

  async function submitPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const payload = {
        supplierId,
        supplierInvoiceNumber: supplierInvoiceNumber.trim(),
        invoiceDate,
        items: items.map((item) => ({
          productId: item.product.id,
          quantity: Number(item.quantity),
          unitCost: Number(item.unitCost),
        })),
        discountAmount: Number(discount),
        taxRateBps: Math.round(Number(taxRate) * 100),
      };
      const fingerprint = JSON.stringify(payload);
      if (purchaseRequest.current?.fingerprint !== fingerprint) {
        purchaseRequest.current = { fingerprint, key: createIdempotencyKey() };
      }
      const created = await inventoryApi.createPurchase({
        ...payload,
        idempotencyKey: purchaseRequest.current.key,
      });
      purchaseRequest.current = null;
      setSelected(created);
      setItems([]);
      setSupplierId("");
      setSupplierInvoiceNumber("");
      setInvoiceDate(today());
      setDiscount("0");
      setTaxRate("0");
      setShowForm(false);
      setNotice({ message: t("purchases.purchaseSaved"), tone: "success" });
      await loadPurchases();
    } catch (cause) {
      setError(errorKey(cause));
    } finally {
      setCreating(false);
    }
  }

  async function openPurchase(id: string) {
    setError(null);
    try {
      setSelected(await inventoryApi.getPurchase(id));
    } catch (cause) {
      setError(errorKey(cause));
    }
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || paying) return;
    setPaying(true);
    setError(null);
    try {
      const payload = {
        amount: Number(paymentAmount),
        method: paymentMethod,
        ...(paymentReference.trim() ? { reference: paymentReference.trim() } : {}),
      };
      const fingerprint = JSON.stringify({ purchaseId: selected.id, ...payload });
      if (paymentRequest.current?.fingerprint !== fingerprint) {
        paymentRequest.current = { fingerprint, key: createIdempotencyKey() };
      }
      const updated = await inventoryApi.recordPurchasePayment(selected.id, {
        ...payload,
        idempotencyKey: paymentRequest.current.key,
      });
      paymentRequest.current = null;
      setSelected(updated);
      setPaymentAmount("");
      setPaymentReference("");
      setNotice({ message: t("purchases.paymentSaved"), tone: "success" });
      await loadPurchases();
    } catch (cause) {
      setError(errorKey(cause));
    } finally {
      setPaying(false);
    }
  }

  return (
    <div className="purchases-workspace">
      {notice && <Toast message={notice.message} tone={notice.tone} onDismiss={() => setNotice(null)} />}
      {error && <Toast message={t(error)} tone="error" />}
      <div className="purchases-toolbar">
        <Input label={t("purchases.searchInvoices")} type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        <Button onClick={() => { setShowForm((value) => !value); setSelected(null); }}>{showForm ? t("actions.cancel") : t("purchases.newInvoice")}</Button>
      </div>

      {showForm && (
        <Card className="purchases-form-card">
          <h2>{t("purchases.newInvoice")}</h2>
          <form onSubmit={(event) => void submitPurchase(event)} className="purchases-form">
            <div className="purchases-supplier-selector">
              <Input
                label={t("purchases.supplier")}
                type="search"
                value={supplierSearch}
                onChange={(event) => {
                  const value = event.target.value;
                  setSupplierSearch(value);
                  setSupplierId("");
                }}
                required
                autoComplete="off"
              />
              {supplierSearch.trim() && !supplierId && (
                <div className="purchases-supplier-results" role="listbox">
                  {suppliers.map((supplier) => (
                    <button
                      key={supplier.id}
                      type="button"
                      role="option"
                      aria-selected={false}
                      onClick={() => {
                        setSupplierId(supplier.id);
                        setSupplierSearch(name(supplier.name, language));
                      }}
                    >
                      {name(supplier.name, language)}
                    </button>
                  ))}
                  {suppliers.length === 0 && <span>{t("suppliers.noSuppliers")}</span>}
                </div>
              )}
              <Button type="button" variant="secondary" size="sm" onClick={() => setSupplierDialog(true)}>
                Add Supplier
              </Button>
            </div>
            <Input label={t("purchases.supplierInvoiceNumber")} value={supplierInvoiceNumber} onChange={(event) => setSupplierInvoiceNumber(event.target.value)} required maxLength={64} />
            <DateInput label={t("purchases.invoiceDate")} value={invoiceDate} onChange={setInvoiceDate} required language={language === "ar" ? "ar" : "en"} />
            <Input label={t("purchases.searchProducts")} type="search" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} />
            <div className="purchases-product-results">
              {products.map((product) => (
                <article key={product.id}>
                  <span><strong>{name(product.name, language)}</strong><small>{product.sku} · {formatNumber(product.quantity, language)} {product.unit}</small></span>
                  <Button size="sm" variant="secondary" onClick={() => addProduct(product)}>{t("purchases.addItem")}</Button>
                </article>
              ))}
              {products.length === 0 && <p>{t("purchases.noProducts")}</p>}
            </div>
            <h3>{t("purchases.items")}</h3>
            <div className="purchases-cart">
              {items.map((item) => (
                <article key={item.product.id}>
                  <strong>{name(item.product.name, language)}</strong>
                  <Input label={t("purchases.quantity")} type="number" min="0.001" step="0.001" value={item.quantity} onChange={(event) => updateItem(item.product.id, "quantity", event.target.value)} required />
                  <Input label={t("purchases.unitCost")} type="number" min="0" step="0.01" value={item.unitCost} onChange={(event) => updateItem(item.product.id, "unitCost", event.target.value)} required />
                  <span>{formatCurrency(Math.max(0, Number(item.quantity) * Number(item.unitCost)), "EGP", language)}</span>
                  <Button type="button" size="sm" variant="quiet" onClick={() => setItems((current) => current.filter((entry) => entry.product.id !== item.product.id))}>{t("purchases.removeItem")}</Button>
                </article>
              ))}
              {items.length === 0 && <EmptyState title={t("purchases.items")} description={t("purchases.noProducts")} />}
            </div>
            <div className="purchases-totals">
              <Input label={t("purchases.discount")} type="number" min="0" step="0.01" value={discount} onChange={(event) => setDiscount(event.target.value)} />
              <Input label={t("purchases.taxRate")} type="number" min="0" max="100" step="0.01" value={taxRate} onChange={(event) => setTaxRate(event.target.value)} />
              <p>{t("purchases.subtotal")}: {totals ? formatCurrency(fromMinorUnits(totals.subtotalCents), currency, language) : "—"}</p>
              <p>{t("purchases.tax")}: {totals ? formatCurrency(fromMinorUnits(totals.taxCents), currency, language) : "—"}</p>
              <strong>{t("purchases.total")}: {totals ? formatCurrency(fromMinorUnits(totals.totalCents), currency, language) : "—"}</strong>
            </div>
            <Button type="submit" loading={creating} disabled={!supplierId || items.length === 0 || !totals}>
              {creating ? t("purchases.savingPurchase") : t("purchases.savePurchase")}
            </Button>
          </form>
        </Card>
      )}

      <Dialog open={supplierDialog} title="Add Supplier" onClose={() => setSupplierDialog(false)} className="inventory-dialog inventory-dialog--compact">
        <form className="inventory-form" onSubmit={(event) => void createSupplier(event)}>
          <div className="inventory-form-grid">
            <Input name="supplierName" label={language === "ar" ? "اسم المورد" : "Supplier name"} required dir={language === "ar" ? "rtl" : "ltr"} />
            <Input name="supplierPhone" label={language === "ar" ? "رقم الهاتف" : "Phone"} required dir="ltr" inputMode="tel" />
          </div>
          {supplierError && <p className="auth-error" role="alert">{supplierError}</p>}
          <div className="inventory-form-actions">
            <Button type="button" variant="secondary" onClick={() => setSupplierDialog(false)}>Cancel</Button>
            <Button type="submit" loading={supplierSaving}>Save Supplier</Button>
          </div>
        </form>
      </Dialog>

      {selected && !showForm && (
        <Card className="purchases-detail">
          <div className="purchases-detail-heading">
            <div><h2>{selected.purchaseNumber}</h2><p>{name(selected.supplier.name, language)} · {selected.supplierInvoiceNumber}</p></div>
            <Badge tone={selected.paymentStatus === "paid" ? "positive" : selected.paymentStatus === "unpaid" ? "warning" : "brand"}>
              {t(selected.paymentStatus === "paid" ? "purchases.fullyPaid" : selected.paymentStatus === "unpaid" ? "purchases.unpaid" : "purchases.partiallyPaid")}
            </Badge>
          </div>
          <p>{t("purchases.invoiceDate")}: {formatDate(selected.invoiceDate, language)}</p>
          <div className="purchases-invoice-lines">
            {selected.items.map((item, index) => (
              <article key={`${item.productId}-${index}`}>
                <strong>{name(item.name, language)}</strong>
                <span>{item.sku}</span>
                <span>{formatNumber(item.quantity, language)} × {formatCurrency(item.unitCost, selected.currency, language)}</span>
                <span>{formatCurrency(item.lineTotal, selected.currency, language)}</span>
              </article>
            ))}
          </div>
          <div className="purchases-detail-totals">
            <p>{t("purchases.total")}: <strong>{formatCurrency(selected.total, selected.currency, language)}</strong></p>
            <p>{t("purchases.paid")}: {formatCurrency(selected.paidAmount, selected.currency, language)}</p>
            <p>{t("purchases.outstandingBalance")}: <strong>{formatCurrency(selected.outstandingBalance, selected.currency, language)}</strong></p>
          </div>
          {selected.payments.map((payment) => (
            <p key={payment.id}>{formatDate(payment.date, language)} · {t(`purchases.${payment.method === "bank-transfer" ? "bankTransfer" : payment.method}`)} · {formatCurrency(payment.amount, selected.currency, language)}{payment.reference ? ` · ${payment.reference}` : ""}</p>
          ))}
          {selected.outstandingBalance > 0 && (
            <form className="purchases-payment-form" onSubmit={(event) => void submitPayment(event)}>
              <h3>{t("purchases.recordPayment")}</h3>
              <Input label={t("purchases.paymentAmount")} type="number" min="0.01" max={selected.outstandingBalance} step="0.01" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} required />
              <Select label={t("purchases.paymentMethod")} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as typeof paymentMethod)} options={[
                { value: "cash", label: t("purchases.cash") },
                { value: "bank-transfer", label: t("purchases.bankTransfer") },
                { value: "card", label: t("purchases.card") },
                { value: "cheque", label: t("purchases.cheque") },
                { value: "other", label: t("purchases.other") },
              ]} />
              <Input label={t("purchases.reference")} value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} maxLength={128} />
              <Button type="submit" loading={paying} disabled={!paymentAmount || toMinorUnits(Number(paymentAmount)) > toMinorUnits(selected.outstandingBalance)}>{t("purchases.savePayment")}</Button>
            </form>
          )}
        </Card>
      )}

      <section className="purchases-history">
        <h2>{t("purchases.invoiceHistory")}</h2>
        {loading ? <LoadingIndicator /> : purchases.length === 0 ? (
          <EmptyState title={t("purchases.noPurchases")} description={t("states.emptyDescription")} />
        ) : purchases.map((purchase) => (
          <button type="button" className="purchase-history-row" key={purchase.id} onClick={() => void openPurchase(purchase.id)}>
            <span><strong>{purchase.purchaseNumber}</strong><small>{name(purchase.supplier.name, language)} · {purchase.supplierInvoiceNumber}</small></span>
            <span>{formatDate(purchase.invoiceDate, language)}</span>
            <span>{formatCurrency(purchase.total, purchase.currency, language)}</span>
            <Badge tone={purchase.paymentStatus === "paid" ? "positive" : purchase.paymentStatus === "unpaid" ? "warning" : "brand"}>
              {t(purchase.paymentStatus === "paid" ? "purchases.fullyPaid" : purchase.paymentStatus === "unpaid" ? "purchases.unpaid" : "purchases.partiallyPaid")}
            </Badge>
          </button>
        ))}
        {pages > 1 && (
          <div className="purchases-pagination">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>{t("inventory.previousPage")}</Button>
            <span>{t("inventory.pageOf", { page, pages })}</span>
            <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>{t("inventory.nextPage")}</Button>
          </div>
        )}
      </section>
    </div>
  );
}
