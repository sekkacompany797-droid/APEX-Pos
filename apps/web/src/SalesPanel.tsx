import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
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
  type CustomerResponse,
  toMinorUnits,
  type InvoiceResponse,
  type ProductResponse,
  type SalesConfig,
} from "@apex-pos/shared";
import { Badge, Button, DateInput, Dialog, Input, Select, Table, Toast, type TableColumn } from "./components";
import { inventoryApi } from "./inventory-api";
import { languageController } from "./i18n";
import "./sales.css";

type SalesPanelProps = { view: "checkout" | "invoices" };
type CartLine = { product: ProductResponse; quantity: number };
type PaymentChoice = "cash" | "card" | "split";
type SalesErrorKey =
  | "sales.permissionDenied"
  | "sales.insufficientStock"
  | "sales.productUnavailable"
  | "sales.productNotFound"
  | "sales.paymentMismatch"
  | "sales.discountTooLarge"
  | "sales.customerArchived"
  | "sales.customerLoadFailed"
  | "sales.checkoutFailed";
type SalesMessageKey = SalesErrorKey | "sales.saleComplete";

function localizedName(value: { en: string; ar: string }, language: string) {
  return language === "ar" ? value.ar : value.en;
}

function saleErrorKey(error: unknown): SalesErrorKey {
  if (error instanceof InventoryApiError) {
    if (error.status === 401 || error.status === 403 || error.code === "permission_denied") {
      return "sales.permissionDenied";
    }
    if (error.code === "insufficient_stock") return "sales.insufficientStock";
    if (error.code === "product_unavailable") return "sales.productUnavailable";
    if (error.code === "product_not_found") return "sales.productNotFound";
    if (error.code === "payment_total_mismatch") return "sales.paymentMismatch";
    if (error.code === "discount_exceeds_subtotal") return "sales.discountTooLarge";
    if (error.code === "customer_archived") return "sales.customerArchived";
    if (error.code === "customer_not_found") return "sales.customerLoadFailed";
  }
  return "sales.checkoutFailed";
}

export function SalesPanel({ view }: SalesPanelProps) {
  const { t } = useTranslation();
  const language = languageController.getLanguage();
  const [config, setConfig] = useState<SalesConfig | null>(null);
  const [canDiscount, setCanDiscount] = useState(false);
  const [canReadCustomers, setCanReadCustomers] = useState(false);
  const [customers, setCustomers] = useState<CustomerResponse[]>([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [customerLookupError, setCustomerLookupError] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [productLoading, setProductLoading] = useState(true);
  const [productError, setProductError] = useState<SalesErrorKey | null>(null);
  const [cartError, setCartError] = useState<SalesErrorKey | null>(null);
  const [discountInput, setDiscountInput] = useState("0");
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>("cash");
  const [splitCashInput, setSplitCashInput] = useState("");
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [notice, setNotice] = useState<{ key: SalesMessageKey; tone: "success" | "error" } | null>(null);
  const [latestInvoice, setLatestInvoice] = useState<InvoiceResponse | null>(null);
  const idempotencyKey = useRef(createIdempotencyKey());
  const [invoicePage, setInvoicePage] = useState<{
    items: InvoiceResponse[];
    page: number;
    pages: number;
  } | null>(null);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceError, setInvoiceError] = useState<SalesErrorKey | null>(null);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [invoicePageNumber, setInvoicePageNumber] = useState(1);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceResponse | null>(null);
  const [customerDialog, setCustomerDialog] = useState(false);
  const [customerSaving, setCustomerSaving] = useState(false);
  const [customerDialogError, setCustomerDialogError] = useState("");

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
        if (active) setProductError(saleErrorKey(error));
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (view !== "checkout" || !canReadCustomers) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void inventoryApi.listCustomers({
        search: customerSearch.trim() || undefined,
        status: "active",
        limit: 15,
      })
        .then((result) => {
          if (!active) return;
          setCustomers(result.items);
          setCustomerLookupError(false);
        })
        .catch(() => {
          if (!active) return;
          setCustomers([]);
          setCustomerLookupError(true);
        });
    }, customerSearch.trim() ? 180 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [canReadCustomers, customerSearch, view]);

  useEffect(() => {
    if (view !== "checkout") return;
    let active = true;
    const timer = window.setTimeout(() => {
      setProductLoading(true);
      setProductError(null);
      void inventoryApi.searchSaleProducts({ search: search.trim(), limit: 30 })
        .then((result) => {
          if (active) setProducts(result.items);
        })
        .catch((error: unknown) => {
          if (active) {
            setProducts([]);
            setProductError(saleErrorKey(error));
          }
        })
        .finally(() => {
          if (active) setProductLoading(false);
        });
    }, search.trim() ? 200 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, view]);

  function addProduct(product: ProductResponse) {
    if (product.quantity <= 0) {
      setCartError("sales.insufficientStock");
      return;
    }
    setCartError(null);
    const existing = cart.find((line) => line.product.id === product.id);
    if (existing?.quantity !== undefined && existing.quantity + 1 > product.quantity) {
      setCartError("sales.insufficientStock");
      return;
    }
    setCart((current) => existing
      ? current.map((line) =>
          line.product.id === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        )
      : [...current, { product, quantity: 1 }],
    );
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && products[0]) {
      event.preventDefault();
      addProduct(products[0]);
    }
  }

  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (customerSaving) return;
    const form = new FormData(event.currentTarget);
    const customerName = String(form.get("customerName") ?? "").trim();
    if (!customerName) {
      setCustomerDialogError("Customer name is required.");
      return;
    }
    setCustomerSaving(true);
    setCustomerDialogError("");
    try {
      const created = await inventoryApi.createCustomer({
        name: { en: customerName, ar: customerName },
        type: "individual",
        phone: String(form.get("customerPhone") ?? "").trim() || undefined,
      });
      setCustomers((current) => [created, ...current]);
      setSelectedCustomerId(created.id);
      setCustomerSearch(localizedName(created.name, language));
      setCustomerDialog(false);
    } catch (cause) {
      setCustomerDialogError(cause instanceof Error ? cause.message : "Customer could not be saved.");
    } finally {
      setCustomerSaving(false);
    }
  }

  async function completeSale() {
    if (!config || !quantityValid || !totalsValid || !paymentValid || checkoutLoading) return;
    const payments = paymentChoice === "split"
      ? [
          { method: "cash" as const, amount: fromMinorUnits(splitCashCents) },
          { method: "card" as const, amount: fromMinorUnits(splitCardCents) },
        ]
      : [{ method: paymentChoice, amount: fromMinorUnits(totals.totalCents) }];

    setCheckoutLoading(true);
    setCartError(null);
    try {
      const invoice = await inventoryApi.createSale({
        idempotencyKey: idempotencyKey.current,
        items: cart.map(({ product, quantity }) => ({ productId: product.id, quantity })),
        ...(selectedCustomerId ? { customerId: selectedCustomerId } : {}),
        discountAmount,
        payments,
      });
      setLatestInvoice(invoice);
      setCart([]);
      setDiscountInput("0");
      setPaymentChoice("cash");
      setSplitCashInput("");
      setSelectedCustomerId("");
      setCustomerSearch("");
      setNotice({ key: "sales.saleComplete", tone: "success" });
      idempotencyKey.current = createIdempotencyKey();
      setSearch("");
    } catch (error) {
      setNotice({ key: saleErrorKey(error), tone: "error" });
    } finally {
      setCheckoutLoading(false);
    }
  }

  const invoiceColumns = useMemo<TableColumn<InvoiceResponse>[]>(() => [
    {
      key: "number",
      header: t("sales.invoiceNumber"),
      cell: (invoice) => (
        <Button
          variant="quiet"
          size="sm"
          className="sales-invoice-link"
          onClick={() => setSelectedInvoice(invoice)}
        >
          {invoice.invoiceNumber}
        </Button>
      ),
    },
    { key: "date", header: t("sales.issueDate"), cell: (invoice) => formatDate(invoice.issuedAt, language) },
    { key: "cashier", header: t("sales.cashier"), cell: (invoice) => invoice.cashierName },
    { key: "payment", header: t("sales.payment"), cell: (invoice) => t(`sales.${invoice.paymentMethod}`) },
    {
      key: "total",
      header: t("sales.total"),
      cell: (invoice) => formatCurrency(invoice.total, invoice.currency, language),
    },
  ], [language, t]);
  useEffect(() => {
    if (view !== "invoices") return;
    let active = true;
    const timer = window.setTimeout(() => {
      setInvoiceLoading(true);
      setInvoiceError(null);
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
            setInvoiceError(saleErrorKey(error));
          }
        })
        .finally(() => {
          if (active) setInvoiceLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [endDate, invoicePageNumber, invoiceSearch, paymentFilter, startDate, view]);

  const dateFilterOptions = [
    { value: "cash", label: t("sales.cash") },
    { value: "card", label: t("sales.card") },
    { value: "split", label: t("sales.split") },
  ];

  return (
    <section className="sales-workspace" dir={getTextDirection(language)}>
      {notice && <Toast message={t(notice.key)} tone={notice.tone} onDismiss={() => setNotice(null)} />}
      <Dialog open={customerDialog} title="Add Customer" onClose={() => setCustomerDialog(false)} className="inventory-dialog inventory-dialog--compact">
        <form className="inventory-form" onSubmit={(event) => void createCustomer(event)}>
          <div className="inventory-form-grid">
            <Input name="customerName" label="Customer name" required />
            <Input name="customerPhone" label="Phone" />
          </div>
          {customerDialogError && <p className="auth-error" role="alert">{customerDialogError}</p>}
          <div className="inventory-form-actions">
            <Button type="button" variant="secondary" onClick={() => setCustomerDialog(false)}>Cancel</Button>
            <Button type="submit" loading={customerSaving}>Save Customer</Button>
          </div>
        </form>
      </Dialog>

      {view === "checkout" ? (
        <>
          <div className="sales-checkout-grid">
            <section className="sales-catalog">
              <div className="sales-section-heading">
                <div>
                  <h2>{t("sales.checkout")}</h2>
                  <p>{t("sales.scanHint")}</p>
                </div>
              </div>
              <Input
                label={t("sales.searchProducts")}
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={handleSearchKeyDown}
                autoComplete="off"
                dir="auto"
                autoFocus
              />
              {productError && <p className="sales-inline-error" role="alert">{t(productError)}</p>}
              {productLoading ? (
                <div className="sales-status" role="status">{t("states.loading")}…</div>
              ) : products.length === 0 ? (
                <div className="sales-status">{t("inventory.noProducts")}</div>
              ) : (
                <div className="sales-product-list">
                  {products.map((product) => (
                    <article className="sales-product" key={product.id}>
                      <div className="sales-product-copy">
                        <strong>{localizedName(product.name, language)}</strong>
                        <span dir="ltr">{product.sku}{product.barcode ? ` · ${product.barcode}` : ""}</span>
                        <span>
                          {t("sales.availableStock")}: {formatNumber(product.quantity, language)} {product.unit}
                        </span>
                      </div>
                      <div className="sales-product-action">
                        <strong>{formatSaleCurrency(product.salePrice)}</strong>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={product.quantity <= 0}
                          onClick={() => addProduct(product)}
                          title={product.quantity <= 0
                            ? t("sales.insufficientStock")
                            : undefined}
                        >
                          {t("sales.addToCart")}
                        </Button>
                        {product.quantity <= 0 && (
                          <small className="sales-field-hint" role="status">
                            {t("sales.insufficientStock")}
                          </small>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="sales-cart">
              <div className="sales-section-heading">
                <h2>{t("sales.cart")}</h2>
                <Badge tone="brand">{formatNumber(cart.length, language)}</Badge>
              </div>
              {canReadCustomers && (
                <div className="sales-customer-picker">
                  <Input
                    label={t("sales.searchCustomers")}
                    type="search"
                    value={customerSearch}
                    onChange={(event) => {
                      setCustomerSearch(event.target.value);
                      setSelectedCustomerId("");
                    }}
                  />
                  <Select
                    label={t("sales.customer")}
                    value={selectedCustomerId}
                    onChange={(event) => setSelectedCustomerId(event.target.value)}
                    options={customers.map((customer) => ({
                      value: customer.id,
                      label: `${localizedName(customer.name, language)}${customer.phone ? ` · ${customer.phone}` : ""}`,
                    }))}
                    placeholder={t("sales.walkIn")}
                  />
                  <Button type="button" variant="secondary" size="sm" onClick={() => setCustomerDialog(true)}>
                    Add Customer
                  </Button>
                  {customerLookupError && <p className="sales-field-hint" role="status">{t("sales.customerLoadFailed")}</p>}
                </div>
              )}
              {cart.length === 0 ? (
                <p className="sales-status">{t("sales.cartEmpty")}</p>
              ) : (
                <div className="sales-cart-lines">
                  {cart.map(({ product, quantity }) => (
                    <article className="sales-cart-line" key={product.id}>
                      <div className="sales-product-copy">
                        <strong>{localizedName(product.name, language)}</strong>
                        <span>{formatSaleCurrency(product.salePrice)}</span>
                        <span>{t("sales.availableStock")}: {formatNumber(product.quantity, language)} {product.unit}</span>
                      </div>
                      <div className="sales-line-controls">
                        <Input
                          label={t("sales.quantity")}
                          type="number"
                          min="0.001"
                          max={product.quantity}
                          step="0.001"
                          value={quantity}
                          aria-label={`${t("sales.quantity")} ${localizedName(product.name, language)}`}
                          onChange={(event) => {
                            const nextQuantity = event.target.value === "" ? 0 : Number(event.target.value);
                            setCart((current) => current.map((line) =>
                              line.product.id === product.id ? { ...line, quantity: nextQuantity } : line,
                            ));
                          }}
                        />
                        <strong>{formatSaleCurrency(product.salePrice * (quantity || 0))}</strong>
                        <Button
                          size="sm"
                          variant="quiet"
                          onClick={() => setCart((current) => current.filter((line) => line.product.id !== product.id))}
                        >
                          {t("sales.removeItem")}
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {cartError && <p className="sales-inline-error" role="alert">{t(cartError)}</p>}
              {cart.length > 0 && (
                <>
                  <div className="sales-discount-row">
                    <Input
                      label={t("sales.discount")}
                      type="number"
                      min="0"
                      step="0.01"
                      max={fromMinorUnits(totals.subtotalCents)}
                      value={discountInput}
                      disabled={!canDiscount}
                      onChange={(event) => setDiscountInput(event.target.value)}
                    />
                    {!canDiscount && <span className="sales-field-hint">{t("sales.discountNotAllowed")}</span>}
                  </div>
                  <div className="sales-totals">
                    <div><span>{t("sales.subtotal")}</span><strong>{formatSaleCurrency(fromMinorUnits(totals.subtotalCents))}</strong></div>
                    <div><span>{t("sales.discount")}</span><strong>−{formatSaleCurrency(fromMinorUnits(totals.discountCents))}</strong></div>
                    <div><span>{t("sales.tax")} ({formatNumber((config?.taxRateBps ?? 0) / 100, language)}%)</span><strong>{formatSaleCurrency(fromMinorUnits(totals.taxCents))}</strong></div>
                    <div className="sales-total-due"><span>{t("sales.total")}</span><strong>{formatSaleCurrency(fromMinorUnits(totals.totalCents))}</strong></div>
                  </div>
                  <div className="sales-payment">
                    <Select
                      label={t("sales.paymentMethod")}
                      value={paymentChoice}
                      onChange={(event) => {
                        const nextMethod = event.target.value as PaymentChoice;
                        setPaymentChoice(nextMethod);
                        if (nextMethod === "split") {
                          setSplitCashInput(fromMinorUnits(Math.floor(totals.totalCents / 2)).toFixed(2));
                        }
                      }}
                      options={[
                        { value: "cash", label: t("sales.cash") },
                        { value: "card", label: t("sales.card") },
                        { value: "split", label: t("sales.split") },
                      ]}
                    />
                    {paymentChoice === "split" && (
                      <div className="sales-split-payment">
                        <Input
                          label={t("sales.cashAmount")}
                          type="number"
                          min="0.01"
                          max={fromMinorUnits(totals.totalCents - 1)}
                          step="0.01"
                          value={splitCashInput}
                          onChange={(event) => setSplitCashInput(event.target.value)}
                        />
                        <div className="sales-card-remainder">
                          <span>{t("sales.cardAmount")}</span>
                          <strong>{Number.isFinite(splitCardCents) && splitCardCents >= 0
                            ? formatSaleCurrency(fromMinorUnits(splitCardCents))
                            : "—"}</strong>
                        </div>
                      </div>
                    )}
                  </div>
                  {!quantityValid && <p className="sales-inline-error" role="alert">{t("sales.insufficientStock")}</p>}
                  {!totalsValid && <p className="sales-inline-error" role="alert">{t("sales.discountTooLarge")}</p>}
                  {!paymentValid && <p className="sales-inline-error" role="alert">{t("sales.paymentMismatch")}</p>}
                  <Button
                    className="sales-checkout-button"
                    size="lg"
                    loading={checkoutLoading}
                    disabled={!config || !quantityValid || !totalsValid || !paymentValid}
                    onClick={() => void completeSale()}
                  >
                    {t(checkoutLoading ? "sales.completingSale" : "sales.completeSale")}
                  </Button>
                </>
              )}
            </section>
          </div>
          {latestInvoice && (
            <InvoiceDetails invoice={latestInvoice} onPrint={() => window.print()} />
          )}
        </>
      ) : (
        <div className="sales-history-layout">
          <section className="sales-history">
            <div className="sales-section-heading">
              <h2>{t("sales.invoiceHistory")}</h2>
              <span>{invoicePage ? formatNumber(invoicePage.items.length, language) : ""}</span>
            </div>
            <div className="sales-history-filters">
              <Input
                label={t("sales.searchInvoices")}
                type="search"
                value={invoiceSearch}
                onChange={(event) => {
                  setInvoiceSearch(event.target.value);
                  setInvoicePageNumber(1);
                }}
              />
              <Select
                label={t("sales.paymentMethod")}
                value={paymentFilter}
                onChange={(event) => {
                  setPaymentFilter(event.target.value);
                  setInvoicePageNumber(1);
                }}
                options={dateFilterOptions}
                placeholder={t("sales.allPayments")}
              />
              <DateInput
                label={t("sales.startDate")}
                value={startDate}
                language={language === "ar" ? "ar" : "en"}
                onChange={(value) => {
                  setStartDate(value);
                  setInvoicePageNumber(1);
                }}
              />
              <DateInput
                label={t("sales.endDate")}
                value={endDate}
                language={language === "ar" ? "ar" : "en"}
                onChange={(value) => {
                  setEndDate(value);
                  setInvoicePageNumber(1);
                }}
              />
            </div>
            {invoiceError && <p className="sales-inline-error" role="alert">{t(invoiceError)}</p>}
            {invoiceLoading ? (
              <div className="sales-status" role="status">{t("sales.loadingInvoices")}</div>
            ) : invoicePage ? (
              <>
                <Table
                  caption={t("sales.invoiceHistory")}
                  columns={invoiceColumns}
                  rows={invoicePage.items}
                  getRowKey={(invoice) => invoice.id}
                  emptyTitle={t("sales.noInvoices")}
                  emptyDescription={t("states.emptyDescription")}
                />
                {invoicePage.pages > 1 && (
                  <div className="sales-pagination">
                    <Button
                      variant="secondary"
                      disabled={invoicePageNumber <= 1}
                      onClick={() => setInvoicePageNumber((page) => page - 1)}
                    >
                      {t("inventory.previousPage")}
                    </Button>
                    <span>{t("inventory.pageOf", { page: invoicePage.page, pages: invoicePage.pages })}</span>
                    <Button
                      variant="secondary"
                      disabled={invoicePageNumber >= invoicePage.pages}
                      onClick={() => setInvoicePageNumber((page) => page + 1)}
                    >
                      {t("inventory.nextPage")}
                    </Button>
                  </div>
                )}
              </>
            ) : null}
          </section>
          {selectedInvoice && (
            <InvoiceDetails invoice={selectedInvoice} onPrint={() => window.print()} />
          )}
        </div>
      )}
    </section>
  );
}

function InvoiceDetails({
  invoice,
  onPrint,
}: {
  invoice: InvoiceResponse;
  onPrint: () => void;
}) {
  const { t } = useTranslation();
  const language = languageController.getLanguage();
  return (
    <section className="sales-invoice-panel">
      <div className="sales-invoice-actions">
        <h2>{t("sales.invoiceDetails")}</h2>
        <Button variant="secondary" onClick={onPrint}>{t("sales.printInvoice")}</Button>
      </div>
      <article className="sales-invoice-print">
        <header className="sales-invoice-header">
          <div className="sales-invoice-brand" dir="ltr">
            <span className="brand-symbol" aria-hidden="true">
              <span className="brand-bar brand-bar--one" />
              <span className="brand-bar brand-bar--two" />
              <span className="brand-bar brand-bar--three" />
              <span className="brand-spark" />
            </span>
            <strong>APEX POS</strong>
          </div>
          <div>
            <h3>{t("sales.invoiceDetails")}</h3>
            <strong dir="ltr">{invoice.invoiceNumber}</strong>
          </div>
        </header>
        <div className="sales-invoice-meta">
          <div><span>{t("sales.issueDate")}</span><strong>{formatDate(invoice.issuedAt, language, { dateStyle: "long", timeStyle: "short" })}</strong></div>
          <div><span>{t("sales.cashier")}</span><strong>{invoice.cashierName}</strong></div>
          <div><span>{t("sales.customer")}</span><strong>{invoice.customer ? localizedName(invoice.customer.name, language) : t("sales.walkIn")}</strong></div>
          <div><span>{t("sales.status")}</span><Badge tone="positive">{t("sales.completed")}</Badge></div>
        </div>
        <div className="sales-invoice-table-wrap">
          <table className="sales-invoice-table">
            <thead>
              <tr>
                <th>{t("inventory.product")}</th>
                <th>{t("sales.quantity")}</th>
                <th>{t("sales.unitPrice")}</th>
                <th>{t("sales.lineTotal")}</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item, index) => (
                <tr key={`${item.productId}-${index}`}>
                  <td><strong>{localizedName(item.name, language)}</strong><small dir="ltr">{item.sku}</small></td>
                  <td>{formatNumber(item.quantity, language)} {item.unit}</td>
                  <td>{formatCurrency(item.unitPrice, invoice.currency, language)}</td>
                  <td>{formatCurrency(item.lineTotal, invoice.currency, language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="sales-invoice-summary">
          <div><span>{t("sales.subtotal")}</span><strong>{formatCurrency(invoice.subtotal, invoice.currency, language)}</strong></div>
          <div><span>{t("sales.discount")}</span><strong>−{formatCurrency(invoice.discountAmount, invoice.currency, language)}</strong></div>
          <div><span>{t("sales.tax")} ({formatNumber(invoice.taxRateBps / 100, language)}%)</span><strong>{formatCurrency(invoice.taxAmount, invoice.currency, language)}</strong></div>
          <div className="sales-invoice-grand-total"><span>{t("sales.total")}</span><strong>{formatCurrency(invoice.total, invoice.currency, language)}</strong></div>
        </div>
        <footer className="sales-invoice-footer">
          <span>{t("sales.paymentMethod")}: {t(`sales.${invoice.paymentMethod}`)}</span>
          <span>{invoice.payments.map((payment) => `${t(`sales.${payment.method}`)}: ${formatCurrency(payment.amount, invoice.currency, language)}`).join(" · ")}</span>
        </footer>
      </article>
    </section>
  );
}
