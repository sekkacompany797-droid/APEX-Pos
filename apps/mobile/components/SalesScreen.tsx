import { useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Print from "expo-print";
import { useTranslation } from "react-i18next";
import {
  calculateSaleTotals,
  createIdempotencyKey,
  formatCurrency,
  formatDate,
  formatNumber,
  fromMinorUnits,
  getTextDirection,
  InventoryApiError,
  toMinorUnits,
  type CustomerResponse,
  type InvoiceResponse,
  type ProductResponse,
  type SalesConfig,
} from "@apex-pos/shared";
import { Badge, Button, Card, DateInput, Dialog, EmptyState, Input, LoadingIndicator, Select, Toast } from "./ui";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { inventoryApi } from "../src/inventory-api";
import { languageController } from "../src/i18n";
import { getFontFamily, useColors } from "../src/theme";

type AppView = "products" | "categories" | "stock" | "pos" | "invoices" | "customers" | "suppliers" | "purchases";
type Props = {
  view: "pos" | "invoices";
  onNavigate: (view: AppView) => void;
  onSignOut: () => void;
};
type CartLine = { product: ProductResponse; quantity: number };
type PaymentChoice = "cash" | "card" | "split";
type SalesErrorKey =
  | "sales.permissionDenied"
  | "sales.insufficientStock"
  | "sales.productUnavailable"
  | "sales.productNotFound"
  | "sales.customerArchived"
  | "sales.customerLoadFailed"
  | "sales.paymentMismatch"
  | "sales.discountTooLarge"
  | "sales.checkoutFailed";
type SalesMessageKey = SalesErrorKey | "sales.saleComplete" | "sales.printFailed";

const appViews: AppView[] = ["products", "categories", "stock", "pos", "invoices", "customers", "suppliers", "purchases"];

function localizedName(value: { en: string; ar: string }, language: string) {
  return language === "ar" ? value.ar : value.en;
}

function errorKey(error: unknown): SalesErrorKey {
  if (error instanceof InventoryApiError) {
    if (error.status === 401 || error.status === 403 || error.code === "permission_denied") {
      return "sales.permissionDenied";
    }
    if (error.code === "insufficient_stock") return "sales.insufficientStock";
    if (error.code === "product_unavailable") return "sales.productUnavailable";
    if (error.code === "product_not_found") return "sales.productNotFound";
    if (error.code === "customer_archived") return "sales.customerArchived";
    if (error.code === "customer_not_found") return "sales.customerLoadFailed";
    if (error.code === "payment_total_mismatch") return "sales.paymentMismatch";
    if (error.code === "discount_exceeds_subtotal") return "sales.discountTooLarge";
  }
  return "sales.checkoutFailed";
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function SalesScreen({ onNavigate, onSignOut, view }: Props) {
  const { t } = useTranslation();
  const colors = useColors();
  const language = languageController.getLanguage();
  const [config, setConfig] = useState<SalesConfig | null>(null);
  const [canDiscount, setCanDiscount] = useState(false);
  const [configError, setConfigError] = useState<SalesErrorKey | null>(null);
  const [productError, setProductError] = useState<SalesErrorKey | null>(null);
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [productLoading, setProductLoading] = useState(false);
  const [customers, setCustomers] = useState<CustomerResponse[]>([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [customerLookupError, setCustomerLookupError] = useState(false);
  const [canReadCustomers, setCanReadCustomers] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartError, setCartError] = useState<SalesErrorKey | null>(null);
  const [discountInput, setDiscountInput] = useState("0");
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>("cash");
  const [splitCashInput, setSplitCashInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ key: SalesMessageKey; tone: "success" | "error" } | null>(null);
  const [invoicePage, setInvoicePage] = useState<{
    items: InvoiceResponse[];
    page: number;
    pages: number;
  } | null>(null);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [invoicePageNumber, setInvoicePageNumber] = useState(1);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceResponse | null>(null);
  const idempotencyKey = useRef(createIdempotencyKey());
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerSaving, setCustomerSaving] = useState(false);

  const discountAmount = Number(discountInput);
  const totals = useMemo(
    () => calculateSaleTotals(
      cart.map(({ product, quantity }) => ({ unitPrice: product.salePrice, quantity })),
      Number.isFinite(discountAmount) && discountAmount >= 0 ? discountAmount : 0,
      config?.taxRateBps ?? 0,
    ),
    [cart, config?.taxRateBps, discountAmount],
  );
  const discountCents = Number.isFinite(discountAmount) ? toMinorUnits(discountAmount) : Number.NaN;
  const splitCashCents = splitCashInput.trim() === "" ? Number.NaN : toMinorUnits(Number(splitCashInput));
  const splitCardCents = totals.totalCents - splitCashCents;
  const quantityValid = cart.length > 0 && cart.every(({ product, quantity }) =>
    Number.isFinite(quantity) &&
    quantity > 0 &&
    quantity <= product.quantity &&
    Number(quantity.toFixed(3)) === quantity,
  );
  const totalsValid =
    Number.isFinite(discountCents) &&
    discountCents >= 0 &&
    discountCents <= totals.subtotalCents &&
    Number.isSafeInteger(totals.totalCents);
  const paymentValid =
    paymentChoice !== "split" ||
    (Number.isSafeInteger(splitCashCents) && splitCashCents > 0 && splitCardCents > 0);
  const formatSaleCurrency = (amount: number) =>
    config ? formatCurrency(amount, config.currency, language) : t("states.loading");

  useEffect(() => {
    let active = true;
    void Promise.all([inventoryApi.getSalesConfig(), inventoryApi.currentUser()])
      .then(([salesConfig, user]) => {
        if (!active) return;
        setConfig(salesConfig);
        setCanDiscount(user.permissions.includes("sales:discount"));
        setCanReadCustomers(user.permissions.includes("customers:read"));
      })
      .catch((error: unknown) => {
        if (active) setConfigError(errorKey(error));
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (view !== "pos" || !canReadCustomers) return;
    let active = true;
    const timer = setTimeout(() => {
      void inventoryApi.listCustomers({
        search: customerSearch.trim() || undefined,
        status: "active",
        page: 1,
        limit: 50,
      })
        .then((result) => {
          if (active) {
            setCustomers(result.items);
            setCustomerLookupError(false);
          }
        })
        .catch(() => {
          if (active) {
            setCustomers([]);
            setCustomerLookupError(true);
          }
        });
    }, customerSearch.trim() ? 200 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [canReadCustomers, customerSearch, view]);

  useEffect(() => {
    if (view !== "pos") return;
    let active = true;
    const timer = setTimeout(() => {
      setProductLoading(true);
      setProductError(null);
      void inventoryApi.searchSaleProducts({
        search: search.trim(),
        limit: 30,
      })
        .then((result) => {
          if (active) setProducts(result.items);
        })
        .catch((error: unknown) => {
          if (active) {
            setProducts([]);
            setProductError(errorKey(error));
          }
        })
        .finally(() => {
          if (active) setProductLoading(false);
        });
    }, search.trim() ? 200 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, view]);

  useEffect(() => {
    if (view !== "invoices") return;
    let active = true;
    const timer = setTimeout(() => {
      setInvoiceLoading(true);
      void inventoryApi.listInvoices({
        search: invoiceSearch.trim() || undefined,
        paymentMethod: paymentFilter ? paymentFilter as "cash" | "card" | "split" : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page: invoicePageNumber,
        limit: 20,
      })
        .then((result) => {
          if (active) setInvoicePage(result);
        })
        .catch((error: unknown) => {
          if (active) {
            setInvoicePage(null);
            setNotice({ key: errorKey(error), tone: "error" });
          }
        })
        .finally(() => {
          if (active) setInvoiceLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [endDate, invoicePageNumber, invoiceSearch, paymentFilter, startDate, view]);

  function addProduct(product: ProductResponse) {
    if (product.quantity <= 0) return;
    setCartError(null);
    const existing = cart.find((line) => line.product.id === product.id);
    if (existing && existing.quantity + 1 > product.quantity) {
      setCartError("sales.insufficientStock");
      return;
    }
    setCart((current) => existing
      ? current.map((line) => line.product.id === product.id
          ? { ...line, quantity: line.quantity + 1 }
          : line)
      : [...current, { product, quantity: 1 }],
    );
  }

  async function createCustomer() {
    if (customerSaving) return;
    const name = customerName.trim();
    if (!name) {
      setNotice({ key: "sales.customerLoadFailed", tone: "error" });
      return;
    }
    setCustomerSaving(true);
    try {
      const created = await inventoryApi.createCustomer({
        name: { en: name, ar: name },
        type: "individual",
        phone: customerPhone.trim() || undefined,
      });
      setCustomers((current) => [created, ...current]);
      setSelectedCustomerId(created.id);
      setCustomerSearch(localizedName(created.name, language));
      setCustomerDialogOpen(false);
      setCustomerName("");
      setCustomerPhone("");
    } catch (cause) {
      setNotice({ key: errorKey(cause), tone: "error" });
    } finally {
      setCustomerSaving(false);
    }
  }

  async function completeSale() {
    if (!config || !quantityValid || !totalsValid || !paymentValid || submitting) return;
    const payments = paymentChoice === "split"
      ? [
          { method: "cash" as const, amount: fromMinorUnits(splitCashCents) },
          { method: "card" as const, amount: fromMinorUnits(splitCardCents) },
        ]
      : [{ method: paymentChoice, amount: fromMinorUnits(totals.totalCents) }];
    setSubmitting(true);
    setCartError(null);
    try {
      const invoice = await inventoryApi.createSale({
        idempotencyKey: idempotencyKey.current,
        ...(selectedCustomerId ? { customerId: selectedCustomerId } : {}),
        items: cart.map(({ product, quantity }) => ({ productId: product.id, quantity })),
        discountAmount,
        payments,
      });
      setSelectedInvoice(invoice);
      setCart([]);
      setDiscountInput("0");
      setPaymentChoice("cash");
      setSplitCashInput("");
      setSearch("");
      setSelectedCustomerId("");
      setCustomerSearch("");
      setNotice({ key: "sales.saleComplete", tone: "success" });
      idempotencyKey.current = createIdempotencyKey();
    } catch (error) {
      setNotice({ key: errorKey(error), tone: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function printInvoice(invoice: InvoiceResponse) {
    const isArabic = language === "ar";
    const labels = {
      title: t("sales.invoiceDetails"),
      date: t("sales.issueDate"),
      cashier: t("sales.cashier"),
      customer: t("sales.customer"),
      item: t("inventory.product"),
      quantity: t("sales.quantity"),
      unitPrice: t("sales.unitPrice"),
      lineTotal: t("sales.lineTotal"),
      subtotal: t("sales.subtotal"),
      discount: t("sales.discount"),
      tax: t("sales.tax"),
      total: t("sales.total"),
      payment: t("sales.paymentMethod"),
    };
    const rows = invoice.items.map((item) => `
      <tr>
        <td>${escapeHtml(localizedName(item.name, language))}<small>${escapeHtml(item.sku)}</small></td>
        <td>${escapeHtml(`${formatNumber(item.quantity, language)} ${item.unit}`)}</td>
        <td>${escapeHtml(formatCurrency(item.unitPrice, invoice.currency, language))}</td>
        <td>${escapeHtml(formatCurrency(item.lineTotal, invoice.currency, language))}</td>
      </tr>
    `).join("");
    const paymentRows = invoice.payments.map((payment) => `
      <div><span>${escapeHtml(t(`sales.${payment.method}`))}</span>
      <strong>${escapeHtml(formatCurrency(payment.amount, invoice.currency, language))}</strong></div>
    `).join("");
    const html = `<!doctype html><html lang="${isArabic ? "ar" : "en"}" dir="${isArabic ? "rtl" : "ltr"}">
      <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>
        body{font-family:Arial,Tahoma,sans-serif;color:#14282d;padding:24px}
        header{display:flex;justify-content:space-between;align-items:start;border-bottom:3px solid #087f82;padding-bottom:16px}
        h1{font-size:23px;margin:0 0 8px}p{margin:4px 0;color:#52666b}
        table{width:100%;border-collapse:collapse;margin-top:26px}
        th,td{padding:12px 8px;border-bottom:1px solid #d5dedc;text-align:start}
        th{background:#edf4f1;color:#40575b}td{font-size:13px}
        td:first-child small{display:block;color:#697a7e;margin-top:4px}
        .summary{width:65%;margin:24px 0 0 auto}
        .summary div{display:flex;justify-content:space-between;padding:6px 0}
        .summary .total{border-top:2px solid #087f82;font-size:18px;font-weight:bold;margin-top:6px;padding-top:12px}
        @media print{body{padding:0}}
      </style></head>
      <body><header><div><h1>APEX POS</h1><p>${escapeHtml(labels.title)}</p></div>
      <div><strong>${escapeHtml(invoice.invoiceNumber)}</strong><p>${escapeHtml(labels.date)}: ${escapeHtml(formatDate(invoice.issuedAt, language, { dateStyle: "long", timeStyle: "short" }))}</p><p>${escapeHtml(labels.cashier)}: ${escapeHtml(invoice.cashierName)}</p><p>${escapeHtml(labels.customer)}: ${escapeHtml(invoice.customer ? localizedName(invoice.customer.name, language) : t("sales.walkIn"))}</p></div></header>
      <table><thead><tr><th>${escapeHtml(labels.item)}</th><th>${escapeHtml(labels.quantity)}</th><th>${escapeHtml(labels.unitPrice)}</th><th>${escapeHtml(labels.lineTotal)}</th></tr></thead><tbody>${rows}</tbody></table>
      <section class="summary"><div><span>${escapeHtml(labels.subtotal)}</span><strong>${escapeHtml(formatCurrency(invoice.subtotal, invoice.currency, language))}</strong></div>
      <div><span>${escapeHtml(labels.discount)}</span><strong>${escapeHtml(formatCurrency(invoice.discountAmount, invoice.currency, language))}</strong></div>
      <div><span>${escapeHtml(labels.tax)}</span><strong>${escapeHtml(formatCurrency(invoice.taxAmount, invoice.currency, language))}</strong></div>
      <div class="total"><span>${escapeHtml(labels.total)}</span><strong>${escapeHtml(formatCurrency(invoice.total, invoice.currency, language))}</strong></div>
      <div><span>${escapeHtml(labels.payment)}</span><strong>${escapeHtml(t(`sales.${invoice.paymentMethod}`))}</strong></div>
      ${paymentRows}</section></body></html>`;
    try {
      await Print.printAsync({ html });
    } catch {
      setNotice({ key: "sales.printFailed", tone: "error" });
    }
  }

  const paymentOptions = [
    { value: "cash", label: t("sales.cash") },
    { value: "card", label: t("sales.card") },
    { value: "split", label: t("sales.split") },
  ];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.canvas }]} edges={["top", "bottom"]}>
      <ScrollView
        contentContainerStyle={[styles.content, { direction: getTextDirection(language) }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topbar}>
          <Text style={[styles.wordmark, { color: colors.brand, fontFamily: getFontFamily(language, "semibold"), writingDirection: "ltr" }]}>
            APEX <Text style={{ color: colors.accent }}>POS</Text>
          </Text>
          <View style={styles.topbarActions}>
            <Button variant="quiet" onPress={onSignOut}>{t("auth.signOut")}</Button>
            <LanguageSwitcher />
          </View>
        </View>

        <View style={[styles.heading, { backgroundColor: colors.surface, borderStartColor: colors.turquoise }]}>
          <Text style={[styles.eyebrow, { color: colors.accent, fontFamily: getFontFamily(language, "semibold") }]}>{t("areas.sales")}</Text>
          <Text style={[styles.title, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>
            {t(view === "pos" ? "sales.title" : "sales.invoiceHistory")}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>
            {t(view === "pos" ? "sales.scanHint" : "sales.invoiceHistory")}
          </Text>
        </View>

        <View style={styles.tabs}>
          {appViews.map((item) => {
            const active = item === view;
            const labelKey = item === "products"
              ? "inventory.products"
              : item === "categories"
                ? "inventory.categories"
                : item === "stock"
                  ? "inventory.stock"
                  : item === "pos"
                    ? "sales.checkout"
                    : item === "invoices"
                      ? "sales.invoices"
                      : item === "customers"
                        ? "customers.title"
                        : item === "suppliers"
                          ? "suppliers.title"
                          : "purchases.title";
            return (
              <Pressable
                key={item}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => onNavigate(item)}
                style={[
                  styles.tab,
                  { backgroundColor: active ? colors.brand : colors.surface, borderColor: active ? colors.brand : colors.border },
                ]}
              >
                <Text style={{ color: active ? colors.onBrand : colors.text, fontFamily: getFontFamily(language, "semibold") }}>
                  {t(labelKey)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {configError && <Toast message={t(configError)} tone="error" />}
        {productError && <Toast message={t(productError)} tone="error" />}
        {notice && <Toast message={t(notice.key)} tone={notice.tone} onDismiss={() => setNotice(null)} />}

        {view === "pos" ? (
          <>
            <Card style={styles.panel}>
              <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("sales.checkout")}</Text>
              <Input
                label={t("sales.searchProducts")}
                value={search}
                onChangeText={setSearch}
                autoCapitalize="none"
                returnKeyType="search"
                onSubmitEditing={() => { if (products[0]) addProduct(products[0]); }}
              />
              {productLoading ? <LoadingIndicator /> : products.length === 0 ? (
                <EmptyState title={t("inventory.noProducts")} description={t("states.emptyDescription")} />
              ) : products.map((product) => (
                <View key={product.id} style={[styles.productRow, { borderBottomColor: colors.border }]}>
                  <View style={styles.flexContent}>
                    <Text style={[styles.itemName, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{localizedName(product.name, language)}</Text>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{product.sku} · {t("sales.availableStock")}: {formatNumber(product.quantity, language)} {product.unit}</Text>
                    <Text style={[styles.value, { color: colors.brand, fontFamily: getFontFamily(language, "semibold") }]}>{formatSaleCurrency(product.salePrice)}</Text>
                  </View>
                  <Button variant="secondary" disabled={product.quantity <= 0} onPress={() => addProduct(product)}>{t("sales.addToCart")}</Button>
                </View>
              ))}
            </Card>

            <Card style={styles.panel}>
              <View style={styles.rowBetween}>
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("sales.cart")}</Text>
                <Badge tone="brand">{formatNumber(cart.length, language)}</Badge>
              </View>
              {canReadCustomers && (
                <>
                  <Input
                    label={t("sales.searchCustomers")}
                    value={customerSearch}
                    onChangeText={setCustomerSearch}
                    autoCapitalize="none"
                    returnKeyType="search"
                  />
                  <Select
                    label={t("sales.customer")}
                    value={selectedCustomerId}
                    options={[
                      { value: "", label: t("sales.walkIn") },
                      ...customers.map((customer) => ({
                        value: customer.id,
                        label: customer.phone
                          ? `${localizedName(customer.name, language)} · ${customer.phone}`
                          : localizedName(customer.name, language),
                      })),
                    ]}
                    onChange={setSelectedCustomerId}
                  />
                  <Button variant="secondary" onPress={() => setCustomerDialogOpen(true)}>
                    {language === "ar" ? "إضافة عميل" : "Add Customer"}
                  </Button>
                  {customerLookupError && (
                    <Text style={[styles.meta, { color: colors.warning, fontFamily: getFontFamily(language) }]}>
                      {t("sales.customerLoadFailed")}
                    </Text>
                  )}
                </>
              )}
              {cart.length === 0 ? (
                <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("sales.cartEmpty")}</Text>
              ) : cart.map(({ product, quantity }) => (
                <View key={product.id} style={[styles.cartLine, { borderBottomColor: colors.border }]}>
                  <View style={styles.flexContent}>
                    <Text style={[styles.itemName, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{localizedName(product.name, language)}</Text>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{formatSaleCurrency(product.salePrice)}</Text>
                  </View>
                  <View style={styles.quantityControls}>
                    <Input
                      label={t("sales.quantity")}
                      value={String(quantity)}
                      onChangeText={(value) => {
                        const nextQuantity = value.trim() === "" ? 0 : Number(value);
                        setCart((current) => current.map((line) =>
                          line.product.id === product.id ? { ...line, quantity: nextQuantity } : line,
                        ));
                      }}
                      keyboardType="decimal-pad"
                      textDirection="ltr"
                    />
                    <Text style={[styles.value, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>
                      {formatSaleCurrency(product.salePrice * (quantity || 0))}
                    </Text>
                    <Button variant="quiet" onPress={() => setCart((current) => current.filter((line) => line.product.id !== product.id))}>
                      {t("sales.removeItem")}
                    </Button>
                  </View>
                </View>
              ))}
              {cartError && <Toast message={t(cartError)} tone="error" />}
              {cart.length > 0 && (
                <>
                  <Input
                    label={t("sales.discount")}
                    value={discountInput}
                    onChangeText={setDiscountInput}
                    keyboardType="decimal-pad"
                    textDirection="ltr"
                    editable={canDiscount}
                    {...(!canDiscount ? { hint: t("sales.discountNotAllowed") } : {})}
                  />
                  <View style={[styles.totals, { borderColor: colors.border }]}>
                    <TotalRow label={t("sales.subtotal")} value={formatSaleCurrency(fromMinorUnits(totals.subtotalCents))} />
                    <TotalRow label={t("sales.discount")} value={`−${formatSaleCurrency(fromMinorUnits(totals.discountCents))}`} />
                    <TotalRow label={`${t("sales.tax")} (${formatNumber((config?.taxRateBps ?? 0) / 100, language)}%)`} value={formatSaleCurrency(fromMinorUnits(totals.taxCents))} />
                    <TotalRow label={t("sales.total")} value={formatSaleCurrency(fromMinorUnits(totals.totalCents))} emphasized />
                  </View>
                  <Select
                    label={t("sales.paymentMethod")}
                    value={paymentChoice}
                    options={paymentOptions}
                    onChange={(value) => {
                      const nextChoice = value as PaymentChoice;
                      setPaymentChoice(nextChoice);
                      if (nextChoice === "split") {
                        setSplitCashInput(fromMinorUnits(Math.floor(totals.totalCents / 2)).toFixed(2));
                      }
                    }}
                  />
                  {paymentChoice === "split" && (
                    <>
                      <Input
                        label={t("sales.cashAmount")}
                        value={splitCashInput}
                        onChangeText={setSplitCashInput}
                        keyboardType="decimal-pad"
                        textDirection="ltr"
                      />
                      <TotalRow
                        label={t("sales.cardAmount")}
                        value={Number.isFinite(splitCardCents) && splitCardCents >= 0
                          ? formatSaleCurrency(fromMinorUnits(splitCardCents))
                          : "—"}
                      />
                    </>
                  )}
                  {!quantityValid && <Text style={[styles.inlineError, { color: colors.danger }]}>{t("sales.insufficientStock")}</Text>}
                  {!totalsValid && <Text style={[styles.inlineError, { color: colors.danger }]}>{t("sales.discountTooLarge")}</Text>}
                  {!paymentValid && <Text style={[styles.inlineError, { color: colors.danger }]}>{t("sales.paymentMismatch")}</Text>}
                  <Button loading={submitting} disabled={!config || !quantityValid || !totalsValid || !paymentValid} onPress={() => void completeSale()}>
                    {t("sales.completeSale")}
                  </Button>
                </>
              )}
            </Card>
          </>
        ) : (
          <Card style={styles.panel}>
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("sales.invoiceHistory")}</Text>
            <Input
              label={t("sales.searchInvoices")}
              value={invoiceSearch}
              onChangeText={(value) => { setInvoiceSearch(value); setInvoicePageNumber(1); }}
              autoCapitalize="none"
            />
            <Select
              label={t("sales.paymentMethod")}
              value={paymentFilter}
              options={paymentOptions}
              placeholder={t("sales.allPayments")}
              onChange={(value) => { setPaymentFilter(value); setInvoicePageNumber(1); }}
            />
            <DateInput label={t("sales.startDate")} value={startDate} onChange={(value) => { setStartDate(value); setInvoicePageNumber(1); }} />
            <DateInput label={t("sales.endDate")} value={endDate} onChange={(value) => { setEndDate(value); setInvoicePageNumber(1); }} />
            {invoiceLoading ? <LoadingIndicator label={t("sales.loadingInvoices")} /> : invoicePage?.items.length ? (
              invoicePage.items.map((invoice) => (
                <Pressable key={invoice.id} onPress={() => setSelectedInvoice(invoice)} accessibilityRole="button">
                  <Card style={styles.invoiceListItem}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.itemName, { color: colors.brand, fontFamily: getFontFamily(language, "semibold") }]}>{invoice.invoiceNumber}</Text>
                      <Badge tone="positive">{t("sales.completed")}</Badge>
                    </View>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{formatDate(invoice.issuedAt, language, { dateStyle: "medium", timeStyle: "short" })} · {t(`sales.${invoice.paymentMethod}`)}</Text>
                    <Text style={[styles.value, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{formatCurrency(invoice.total, invoice.currency, language)}</Text>
                  </Card>
                </Pressable>
              ))
            ) : invoicePage ? (
              <EmptyState title={t("sales.noInvoices")} description={t("states.emptyDescription")} />
            ) : null}
            {invoicePage && invoicePage.pages > 1 && (
              <View style={styles.pagination}>
                <Button variant="secondary" disabled={invoicePageNumber <= 1} onPress={() => setInvoicePageNumber((page) => page - 1)}>{t("inventory.previousPage")}</Button>
                <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("inventory.pageOf", { page: invoicePage.page, pages: invoicePage.pages })}</Text>
                <Button variant="secondary" disabled={invoicePageNumber >= invoicePage.pages} onPress={() => setInvoicePageNumber((page) => page + 1)}>{t("inventory.nextPage")}</Button>
              </View>
            )}
          </Card>
        )}

        {selectedInvoice && (
          <Card style={styles.panel}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("sales.invoiceDetails")}</Text>
              <Button variant="secondary" onPress={() => void printInvoice(selectedInvoice)}>{t("sales.printInvoice")}</Button>
            </View>
            <Text style={[styles.invoiceNumber, { color: colors.brand, fontFamily: getFontFamily(language, "semibold") }]}>{selectedInvoice.invoiceNumber}</Text>
            <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{formatDate(selectedInvoice.issuedAt, language, { dateStyle: "long", timeStyle: "short" })}</Text>
            <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("sales.cashier")}: {selectedInvoice.cashierName}</Text>
            {selectedInvoice.items.map((item, index) => (
              <View key={`${item.productId}-${index}`} style={[styles.invoiceLine, { borderBottomColor: colors.border }]}>
                <View style={styles.flexContent}>
                  <Text style={[styles.itemName, { color: colors.text, fontFamily: getFontFamily(language, "medium") }]}>{localizedName(item.name, language)}</Text>
                  <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{item.sku} · {formatNumber(item.quantity, language)} {item.unit}</Text>
                </View>
                <Text style={[styles.value, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{formatCurrency(item.lineTotal, selectedInvoice.currency, language)}</Text>
              </View>
            ))}
            <View style={[styles.totals, { borderColor: colors.border }]}>
              <TotalRow label={t("sales.subtotal")} value={formatCurrency(selectedInvoice.subtotal, selectedInvoice.currency, language)} />
              <TotalRow label={t("sales.discount")} value={`−${formatCurrency(selectedInvoice.discountAmount, selectedInvoice.currency, language)}`} />
              <TotalRow label={t("sales.tax")} value={formatCurrency(selectedInvoice.taxAmount, selectedInvoice.currency, language)} />
              <TotalRow label={t("sales.total")} value={formatCurrency(selectedInvoice.total, selectedInvoice.currency, language)} emphasized />
            </View>
            <Text style={[styles.itemName, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("sales.payment")}</Text>
            {selectedInvoice.payments.map((payment, index) => (
              <TotalRow
                key={`${payment.method}-${index}`}
                label={t(`sales.${payment.method}`)}
                value={formatCurrency(payment.amount, selectedInvoice.currency, language)}
              />
            ))}
          </Card>
        )}
      </ScrollView>
      <Dialog visible={customerDialogOpen} title={language === "ar" ? "إضافة عميل" : "Add Customer"} onClose={() => setCustomerDialogOpen(false)}>
        <View style={{ padding: 16, gap: 12 }}>
          <Input
            label={language === "ar" ? "اسم العميل" : "Customer name"}
            value={customerName}
            onChangeText={setCustomerName}
            textDirection={language === "ar" ? "rtl" : "ltr"}
            required
          />
          <Input
            label={language === "ar" ? "رقم الهاتف" : "Phone"}
            value={customerPhone}
            onChangeText={setCustomerPhone}
            textDirection="ltr"
            keyboardType="phone-pad"
          />
          <Button loading={customerSaving} onPress={() => void createCustomer()}>
            {language === "ar" ? "حفظ العميل" : "Save Customer"}
          </Button>
        </View>
      </Dialog>
    </SafeAreaView>
  );
}

function TotalRow({
  emphasized = false,
  label,
  value,
}: {
  emphasized?: boolean;
  label: string;
  value: string;
}) {
  const colors = useColors();
  const language = languageController.getLanguage();
  return (
    <View style={styles.totalRow}>
      <Text style={[
        styles.totalLabel,
        { color: emphasized ? colors.text : colors.textMuted, fontFamily: getFontFamily(language, emphasized ? "semibold" : "regular") },
      ]}>{label}</Text>
      <Text style={[
        styles.totalValue,
        { color: emphasized ? colors.brand : colors.text, fontFamily: getFontFamily(language, "semibold") },
      ]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 36, gap: 16 },
  topbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  wordmark: { fontSize: 20, letterSpacing: 0.4 },
  topbarActions: { flexDirection: "row", alignItems: "center" },
  heading: { borderStartWidth: 4, padding: 18, gap: 7 },
  eyebrow: { fontSize: 12, textTransform: "uppercase", letterSpacing: 1 },
  title: { fontSize: 24 },
  subtitle: { fontSize: 14, lineHeight: 21 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  tab: { minHeight: 42, borderWidth: 1, paddingHorizontal: 10, alignItems: "center", justifyContent: "center" },
  panel: { padding: 16, gap: 13 },
  sectionTitle: { fontSize: 18, marginBottom: 3 },
  productRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  cartLine: { gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  quantityControls: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10 },
  invoiceLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  invoiceListItem: { marginTop: 10, padding: 14, gap: 8 },
  invoiceNumber: { fontSize: 20 },
  flexContent: { flex: 1, minWidth: 0, gap: 4 },
  itemName: { fontSize: 15 },
  meta: { fontSize: 12, lineHeight: 18 },
  value: { fontSize: 15 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  totals: { gap: 10, paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1 },
  totalRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  totalLabel: { fontSize: 14 },
  totalValue: { fontSize: 14, fontVariant: ["tabular-nums"] },
  inlineError: { fontSize: 13 },
  pagination: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 12 },
});
