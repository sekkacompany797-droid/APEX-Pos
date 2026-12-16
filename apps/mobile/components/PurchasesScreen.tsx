import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import {
  calculatePurchaseTotals,
  createIdempotencyKey,
  fromMinorUnits,
  formatCurrency,
  formatDate,
  formatNumber,
  getTextDirection,
  InventoryApiError,
  toMinorUnits,
  type ProductResponse,
  type PurchaseResponse,
  type SupplierResponse,
} from "@apex-pos/shared";
import { Badge, Button, Card, DateInput, Dialog, EmptyState, Input, LoadingIndicator, Select, Toast } from "./ui";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { inventoryApi } from "../src/inventory-api";
import { languageController } from "../src/i18n";
import { getFontFamily, useColors } from "../src/theme";

type AppView = "products" | "categories" | "stock" | "pos" | "invoices" | "customers" | "suppliers" | "purchases";
type Props = { onNavigate: (view: AppView) => void; onSignOut: () => void };
type DraftItem = { product: ProductResponse; quantity: string; unitCost: string };
type PaymentMethod = "cash" | "bank-transfer" | "card" | "cheque" | "other";
type ErrorKey =
  | "purchases.permissionDenied"
  | "purchases.supplierArchived"
  | "purchases.supplierInvoiceExists"
  | "purchases.discountTooLarge"
  | "purchases.paymentExceedsBalance"
  | "purchases.stockConflict"
  | "purchases.productArchived"
  | "purchases.invalidForm"
  | "purchases.requestFailed";

const appViews: AppView[] = ["products", "categories", "stock", "pos", "invoices", "customers", "suppliers", "purchases"];

function localizedName(value: { en: string; ar: string }, language: string) {
  return language === "ar" ? value.ar : value.en;
}

function getErrorKey(error: unknown): ErrorKey {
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

export function PurchasesScreen({ onNavigate, onSignOut }: Props) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const language = languageController.getLanguage();
  const [canRead, setCanRead] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const [permissionReady, setPermissionReady] = useState(false);
  const [permissionLoadFailed, setPermissionLoadFailed] = useState(false);
  const [purchases, setPurchases] = useState<PurchaseResponse[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierResponse[]>([]);
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [currency, setCurrency] = useState("EGP");
  const [selected, setSelected] = useState<PurchaseResponse | null>(null);
  const [search, setSearch] = useState("");
  const [supplierSearch, setSupplierSearch] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(today);
  const [discount, setDiscount] = useState("0");
  const [taxRate, setTaxRate] = useState("0");
  const [items, setItems] = useState<DraftItem[]>([]);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("bank-transfer");
  const [paymentReference, setPaymentReference] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [notice, setNotice] = useState<{ key: "purchases.purchaseSaved" | "purchases.paymentSaved"; tone: "success" | "error" } | null>(null);
  const purchaseRequest = useRef<{ fingerprint: string; key: string } | null>(null);
  const paymentRequest = useRef<{ fingerprint: string; key: string } | null>(null);
  const [supplierDialogOpen, setSupplierDialogOpen] = useState(false);
  const [supplierName, setSupplierName] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [supplierSaving, setSupplierSaving] = useState(false);

  const loadPurchases = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [config, result] = await Promise.all([
        inventoryApi.getPurchaseConfig(),
        inventoryApi.listPurchases({ search: search.trim() || undefined, page, limit: 30 }),
      ]);
      setCurrency(config.currency);
      setPurchases(result.items);
      setPages(result.pages);
    } catch (cause) {
      setError(getErrorKey(cause));
    } finally {
      setLoading(false);
    }
  }, [canRead, page, search]);

  useEffect(() => {
    let active = true;
    void inventoryApi.currentUser()
      .then((user) => {
        if (!active) return;
        setCanRead(user.permissions.includes("purchases:read"));
        setCanWrite(user.permissions.includes("purchases:write"));
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(getErrorKey(cause));
          setPermissionLoadFailed(true);
        }
      })
      .finally(() => { if (active) setPermissionReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void loadPurchases(); }, 250);
    return () => clearTimeout(timer);
  }, [i18n.resolvedLanguage, loadPurchases]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void inventoryApi.listPurchaseSuppliers({ search: supplierSearch.trim() || undefined, limit: 30 })
        .then((page) => { if (active) setSuppliers(page.items); })
        .catch((cause: unknown) => { if (active) setError(getErrorKey(cause)); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [i18n.resolvedLanguage, supplierSearch]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void inventoryApi.listPurchaseProducts({ search: productSearch.trim() || undefined, limit: 20 })
        .then((page) => { if (active) setProducts(page.items); })
        .catch((cause: unknown) => { if (active) setError(getErrorKey(cause)); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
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

  async function createSupplier() {
    if (supplierSaving) return;
    const name = supplierName.trim();
    const phone = supplierPhone.trim();
    if (!name || phone.replace(/\D/g, "").length < 6) {
      setError("purchases.invalidForm");
      return;
    }
    setSupplierSaving(true);
    try {
      const created = await inventoryApi.createSupplier({
        name: language === "ar" ? { en: "", ar: name } : { en: name, ar: "" },
        phone,
      });
      setSuppliers((current) => [created, ...current]);
      setSupplierId(created.id);
      setSupplierSearch(localizedName(created.name, language));
      setSupplierDialogOpen(false);
      setSupplierName("");
      setSupplierPhone("");
    } catch (cause) {
      setError(getErrorKey(cause));
    } finally {
      setSupplierSaving(false);
    }
  }

  async function createPurchase() {
    if (saving || !canWrite || !supplierId || !invoiceNumber.trim() || items.length === 0 || !totals) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        supplierId,
        supplierInvoiceNumber: invoiceNumber.trim(),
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
      const purchase = await inventoryApi.createPurchase({
        ...payload,
        idempotencyKey: purchaseRequest.current.key,
      });
      purchaseRequest.current = null;
      setSelected(purchase);
      setShowForm(false);
      setItems([]);
      setSupplierId("");
      setInvoiceNumber("");
      setInvoiceDate(today());
      setDiscount("0");
      setTaxRate("0");
      setNotice({ key: "purchases.purchaseSaved", tone: "success" });
      await loadPurchases();
    } catch (cause) {
      setError(getErrorKey(cause));
    } finally {
      setSaving(false);
    }
  }

  async function openPurchase(id: string) {
    setError(null);
    try {
      setSelected(await inventoryApi.getPurchase(id));
    } catch (cause) {
      setError(getErrorKey(cause));
    }
  }

  async function recordPayment() {
    if (!selected || paying || !canWrite) return;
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
      setNotice({ key: "purchases.paymentSaved", tone: "success" });
      await loadPurchases();
    } catch (cause) {
      setError(getErrorKey(cause));
    } finally {
      setPaying(false);
    }
  }

  function localizedPaymentStatus(purchase: PurchaseResponse) {
    return t(purchase.paymentStatus === "paid"
      ? "purchases.fullyPaid"
      : purchase.paymentStatus === "unpaid"
        ? "purchases.unpaid"
        : "purchases.partiallyPaid");
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.canvas }]}>
      <ScrollView contentContainerStyle={[styles.content, { direction: getTextDirection(language) }]} keyboardShouldPersistTaps="handled">
        <View style={styles.topbar}>
          <Text style={[styles.wordmark, { color: colors.brand, fontFamily: getFontFamily(language, "semibold") }]}>APEX <Text style={{ color: colors.accent }}>POS</Text></Text>
          <View style={styles.topbarActions}>
            <Button variant="quiet" onPress={onSignOut}>{t("auth.signOut")}</Button>
            <LanguageSwitcher />
          </View>
        </View>
        <View style={[styles.heading, { backgroundColor: colors.surface, borderStartColor: colors.amber }]}>
          <Text style={[styles.eyebrow, { color: colors.accent, fontFamily: getFontFamily(language, "semibold") }]}>{t("areas.purchases")}</Text>
          <Text style={[styles.title, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("purchases.title")}</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("purchases.subtitle")}</Text>
        </View>
        <View style={styles.tabs}>
          {appViews.map((item) => {
            const label = item === "products" ? "inventory.products"
              : item === "categories" ? "inventory.categories"
                : item === "stock" ? "inventory.stock"
                  : item === "pos" ? "sales.checkout"
                    : item === "invoices" ? "sales.invoices"
                      : item === "customers" ? "customers.title"
                        : item === "suppliers" ? "suppliers.title" : "purchases.title";
            return (
              <Pressable key={item} accessibilityRole="tab" onPress={() => onNavigate(item)} style={[styles.tab, { backgroundColor: item === "purchases" ? colors.brand : colors.surface, borderColor: item === "purchases" ? colors.brand : colors.border }]}>
                <Text style={{ color: item === "purchases" ? colors.onBrand : colors.text, fontFamily: getFontFamily(language, "semibold") }}>{t(label)}</Text>
              </Pressable>
            );
          })}
        </View>

        {notice && <Toast message={t(notice.key)} tone={notice.tone} onDismiss={() => setNotice(null)} />}
        {error && <Toast message={t(error)} tone="error" />}
        {!permissionReady ? <LoadingIndicator /> : !canRead ? (
          <EmptyState title={t(permissionLoadFailed ? "purchases.requestFailed" : "purchases.permissionDenied")} description={t("states.errorDescription")} />
        ) : (
          <>
            <Card style={styles.panel}>
              <Input label={t("purchases.searchInvoices")} value={search} onChangeText={(value) => { setSearch(value); setPage(1); }} autoCapitalize="none" returnKeyType="search" />
              {canWrite && <Button onPress={() => { setShowForm((value) => !value); setSelected(null); }}>{showForm ? t("actions.cancel") : t("purchases.newInvoice")}</Button>}
            </Card>

            {showForm && canWrite && (
              <Card style={styles.panel}>
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("purchases.newInvoice")}</Text>
                <Input label={t("purchases.searchSuppliers")} value={supplierSearch} onChangeText={setSupplierSearch} autoCapitalize="none" />
                <Select
                  label={t("purchases.supplier")}
                  value={supplierId}
                  options={suppliers.map((supplier) => ({ value: supplier.id, label: localizedName(supplier.name, language) }))}
                  onChange={setSupplierId}
                />
                <Button variant="secondary" onPress={() => setSupplierDialogOpen(true)}>
                  {language === "ar" ? "إضافة مورد" : "Add Supplier"}
                </Button>
                <Input label={t("purchases.supplierInvoiceNumber")} value={invoiceNumber} onChangeText={setInvoiceNumber} textDirection="ltr" maxLength={64} required />
                <DateInput label={t("purchases.invoiceDate")} value={invoiceDate} onChange={setInvoiceDate} required />
                <Input label={t("purchases.searchProducts")} value={productSearch} onChangeText={setProductSearch} autoCapitalize="none" />
                {products.map((product) => (
                  <View key={product.id} style={[styles.productRow, { borderBottomColor: colors.border }]}>
                    <View style={styles.flexContent}>
                      <Text style={[styles.rowTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{localizedName(product.name, language)}</Text>
                      <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{product.sku} · {formatNumber(product.quantity, language)} {product.unit}</Text>
                    </View>
                    <Button variant="secondary" onPress={() => addProduct(product)}>{t("purchases.addItem")}</Button>
                  </View>
                ))}
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("purchases.items")}</Text>
                {items.map((item) => (
                  <View key={item.product.id} style={[styles.cartItem, { borderBottomColor: colors.border }]}>
                    <Text style={[styles.rowTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{localizedName(item.product.name, language)}</Text>
                    <Input label={t("purchases.quantity")} value={item.quantity} onChangeText={(value) => updateItem(item.product.id, "quantity", value)} keyboardType="decimal-pad" textDirection="ltr" />
                    <Input label={t("purchases.unitCost")} value={item.unitCost} onChangeText={(value) => updateItem(item.product.id, "unitCost", value)} keyboardType="decimal-pad" textDirection="ltr" />
                    <Button variant="quiet" onPress={() => setItems((current) => current.filter((entry) => entry.product.id !== item.product.id))}>{t("purchases.removeItem")}</Button>
                  </View>
                ))}
                {items.length === 0 && <EmptyState title={t("purchases.items")} description={t("purchases.noProducts")} />}
                <Input label={t("purchases.discount")} value={discount} onChangeText={setDiscount} keyboardType="decimal-pad" textDirection="ltr" />
                <Input label={t("purchases.taxRate")} value={taxRate} onChangeText={setTaxRate} keyboardType="decimal-pad" textDirection="ltr" />
                <View style={[styles.totalBox, { backgroundColor: colors.surfaceMuted }]}>
                  <SummaryLine label={t("purchases.subtotal")} value={totals ? formatCurrency(fromMinorUnits(totals.subtotalCents), currency, language) : "—"} />
                  <SummaryLine label={t("purchases.tax")} value={totals ? formatCurrency(fromMinorUnits(totals.taxCents), currency, language) : "—"} />
                  <SummaryLine label={t("purchases.total")} value={totals ? formatCurrency(fromMinorUnits(totals.totalCents), currency, language) : "—"} strong />
                </View>
                <Button loading={saving} disabled={!supplierId || !invoiceNumber.trim() || items.length === 0 || !totals} onPress={() => void createPurchase()}>
                  {saving ? t("purchases.savingPurchase") : t("purchases.savePurchase")}
                </Button>
              </Card>
            )}

            {selected && !showForm && (
              <Card style={styles.panel}>
                <View style={styles.rowBetween}>
                  <View style={styles.flexContent}>
                    <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{selected.purchaseNumber}</Text>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{localizedName(selected.supplier.name, language)} · {selected.supplierInvoiceNumber}</Text>
                  </View>
                  <Badge tone={selected.paymentStatus === "paid" ? "positive" : selected.paymentStatus === "unpaid" ? "warning" : "brand"}>{localizedPaymentStatus(selected)}</Badge>
                </View>
                <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("purchases.invoiceDate")}: {formatDate(selected.invoiceDate, language)}</Text>
                {selected.items.map((item, index) => (
                  <View key={`${item.productId}-${index}`} style={[styles.productRow, { borderBottomColor: colors.border }]}>
                    <View style={styles.flexContent}>
                      <Text style={[styles.rowTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{localizedName(item.name, language)}</Text>
                      <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{item.sku} · {formatNumber(item.quantity, language)} × {formatCurrency(item.unitCost, selected.currency, language)}</Text>
                    </View>
                    <Text style={[styles.amount, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{formatCurrency(item.lineTotal, selected.currency, language)}</Text>
                  </View>
                ))}
                <SummaryLine label={t("purchases.total")} value={formatCurrency(selected.total, selected.currency, language)} strong />
                <SummaryLine label={t("purchases.paid")} value={formatCurrency(selected.paidAmount, selected.currency, language)} />
                <SummaryLine label={t("purchases.outstandingBalance")} value={formatCurrency(selected.outstandingBalance, selected.currency, language)} strong />
                {selected.payments.map((payment) => (
                  <Text key={payment.id} style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>
                    {formatDate(payment.date, language)} · {t(`purchases.${payment.method === "bank-transfer" ? "bankTransfer" : payment.method}`)} · {formatCurrency(payment.amount, selected.currency, language)}{payment.reference ? ` · ${payment.reference}` : ""}
                  </Text>
                ))}
                {canWrite && selected.outstandingBalance > 0 && (
                  <>
                    <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("purchases.recordPayment")}</Text>
                    <Input label={t("purchases.paymentAmount")} value={paymentAmount} onChangeText={setPaymentAmount} keyboardType="decimal-pad" textDirection="ltr" />
                    <Select label={t("purchases.paymentMethod")} value={paymentMethod} options={[
                      { value: "cash", label: t("purchases.cash") },
                      { value: "bank-transfer", label: t("purchases.bankTransfer") },
                      { value: "card", label: t("purchases.card") },
                      { value: "cheque", label: t("purchases.cheque") },
                      { value: "other", label: t("purchases.other") },
                    ]} onChange={(value) => setPaymentMethod(value as PaymentMethod)} />
                    <Input label={t("purchases.reference")} value={paymentReference} onChangeText={setPaymentReference} textDirection="ltr" />
                    <Button loading={paying} disabled={!paymentAmount || toMinorUnits(Number(paymentAmount)) > toMinorUnits(selected.outstandingBalance)} onPress={() => void recordPayment()}>{t("purchases.savePayment")}</Button>
                  </>
                )}
              </Card>
            )}

            <Card style={styles.panel}>
              <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("purchases.invoiceHistory")}</Text>
              {loading ? <LoadingIndicator /> : purchases.length === 0 ? (
                <EmptyState title={t("purchases.noPurchases")} description={t("states.emptyDescription")} />
              ) : purchases.map((purchase) => (
                <Pressable key={purchase.id} accessibilityRole="button" onPress={() => void openPurchase(purchase.id)}>
                  <View style={[styles.historyRow, { borderBottomColor: colors.border }]}>
                    <View style={styles.flexContent}>
                      <Text style={[styles.rowTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{purchase.purchaseNumber}</Text>
                      <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{localizedName(purchase.supplier.name, language)} · {purchase.supplierInvoiceNumber}</Text>
                      <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{formatDate(purchase.invoiceDate, language)}</Text>
                    </View>
                    <View style={styles.rowEnd}>
                      <Text style={[styles.amount, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{formatCurrency(purchase.total, purchase.currency, language)}</Text>
                      <Badge tone={purchase.paymentStatus === "paid" ? "positive" : purchase.paymentStatus === "unpaid" ? "warning" : "brand"}>{localizedPaymentStatus(purchase)}</Badge>
                    </View>
                  </View>
                </Pressable>
              ))}
              {pages > 1 && (
                <View style={styles.pagination}>
                  <Button variant="secondary" disabled={page <= 1} onPress={() => setPage((value) => value - 1)}>{t("inventory.previousPage")}</Button>
                  <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("inventory.pageOf", { page: formatNumber(page, language), pages: formatNumber(pages, language) })}</Text>
                  <Button variant="secondary" disabled={page >= pages} onPress={() => setPage((value) => value + 1)}>{t("inventory.nextPage")}</Button>
                </View>
              )}
            </Card>
          </>
        )}
      </ScrollView>
      <Dialog visible={supplierDialogOpen} title={language === "ar" ? "إضافة مورد" : "Add Supplier"} onClose={() => setSupplierDialogOpen(false)}>
        <View style={{ padding: 16, gap: 12 }}>
          <Input
            label={language === "ar" ? "اسم المورد" : "Supplier name"}
            value={supplierName}
            onChangeText={setSupplierName}
            textDirection={language === "ar" ? "rtl" : "ltr"}
            required
          />
          <Input
            label={language === "ar" ? "رقم الهاتف" : "Phone"}
            value={supplierPhone}
            onChangeText={setSupplierPhone}
            textDirection="ltr"
            keyboardType="phone-pad"
            required
          />
          <Button loading={supplierSaving} onPress={() => void createSupplier()}>
            {language === "ar" ? "حفظ المورد" : "Save Supplier"}
          </Button>
        </View>
      </Dialog>
    </SafeAreaView>
  );
}

function SummaryLine({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  const colors = useColors();
  const language = languageController.getLanguage();
  return (
    <View style={styles.rowBetween}>
      <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{label}</Text>
      <Text style={[strong && styles.amount, { color: strong ? colors.text : colors.textMuted, fontFamily: getFontFamily(language, strong ? "semibold" : "regular") }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  topbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  topbarActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  wordmark: { fontSize: 20, letterSpacing: 0.6 },
  heading: { padding: 18, borderStartWidth: 4, gap: 5, borderRadius: 12 },
  eyebrow: { fontSize: 12, textTransform: "uppercase", letterSpacing: 0.8 },
  title: { fontSize: 24 },
  subtitle: { fontSize: 14, lineHeight: 21 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tab: { minHeight: 44, justifyContent: "center", paddingHorizontal: 13, borderWidth: 1, borderRadius: 9 },
  panel: { padding: 16, gap: 14 },
  sectionTitle: { fontSize: 18 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  rowEnd: { alignItems: "flex-end", gap: 5 },
  flexContent: { flex: 1, gap: 3 },
  productRow: { minHeight: 64, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  cartItem: { gap: 9, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  historyRow: { minHeight: 76, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  pagination: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 8 },
  rowTitle: { fontSize: 15 },
  meta: { fontSize: 12, lineHeight: 18 },
  amount: { fontSize: 15 },
  totalBox: { padding: 12, gap: 10, borderRadius: 9 },
});
