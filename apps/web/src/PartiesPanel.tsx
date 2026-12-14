import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  formatCurrency,
  formatDate,
  formatNumber,
  getTextDirection,
  InventoryApiError,
  type CustomerDetailResponse,
  type CustomerResponse,
  type CustomerTransaction,
  type SupplierDetailResponse,
  type SupplierResponse,
  type SupplierTransaction,
} from "@apex-pos/shared";
import { Badge, Button, Dialog, Input, Select, Table, Toast, type TableColumn } from "./components";
import { inventoryApi } from "./inventory-api";
import { languageController } from "./i18n";
import "./parties.css";

type DirectoryKind = "customers" | "suppliers";
type Party = CustomerResponse | SupplierResponse;
type PartyDetail = CustomerDetailResponse | SupplierDetailResponse;
type Page<T> = { items: T[]; page: number; pages: number; total: number };
type PartyErrorKey =
  | "customers.duplicateContact"
  | "suppliers.duplicateContact"
  | "inventory.permissionDenied"
  | "customers.requestFailed"
  | "suppliers.requestFailed";

function localizedName(value: { en: string; ar: string }, language: string) {
  return language === "ar" ? value.ar : value.en;
}

function isCustomer(party: Party): party is CustomerResponse {
  return "type" in party;
}

function errorKey(kind: DirectoryKind, error: unknown): PartyErrorKey {
  if (error instanceof InventoryApiError && error.code === "duplicate_contact") {
    return kind === "customers" ? "customers.duplicateContact" : "suppliers.duplicateContact";
  }
  if (error instanceof InventoryApiError && (error.status === 401 || error.status === 403)) {
    return "inventory.permissionDenied";
  }
  return kind === "customers" ? "customers.requestFailed" : "suppliers.requestFailed";
}

export function PartiesPanel({ kind }: { kind: DirectoryKind }) {
  const { t, i18n } = useTranslation();
  const language = languageController.getLanguage();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"active" | "archived">("active");
  const [page, setPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pageData, setPageData] = useState<Page<Party> | null>(null);
  const [detail, setDetail] = useState<PartyDetail | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loadError, setLoadError] = useState<PartyErrorKey | null>(null);
  const [detailError, setDetailError] = useState<PartyErrorKey | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Party | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const isCustomerKind = kind === "customers";
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  const [canRead, setCanRead] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const [customerPayment, setCustomerPayment] = useState({ saleId: "", amount: "", method: "cash", reference: "" });
  const [customerPayments, setCustomerPayments] = useState<any>(null);

  useEffect(() => {
    let active = true;
    void inventoryApi.currentUser()
      .then((user) => {
        if (!active) return;
        setCanRead(user.permissions.includes(`${kind}:read`));
        setCanWrite(user.permissions.includes(`${kind}:write`));
      })
      .catch(() => {
        if (active) {
          setCanRead(false);
          setCanWrite(false);
        }
      })
      .finally(() => {
        if (active) setPermissionsLoaded(true);
      });
    return () => { active = false; };
  }, [kind]);

  useEffect(() => {
    if (!permissionsLoaded) return;
    if (!canRead) {
      setLoading(false);
      setPageData(null);
      setLoadError("inventory.permissionDenied");
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setLoadError(null);
      const query = { search: search.trim() || undefined, status, page, limit: 20 };
      const request = kind === "customers"
        ? inventoryApi.listCustomers(query)
        : inventoryApi.listSuppliers(query);
      void request
        .then((result) => {
          if (active) setPageData(result as Page<Party>);
        })
        .catch((error: unknown) => {
          if (active) {
            setPageData(null);
            setLoadError(errorKey(kind, error));
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, search.trim() ? 180 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [canRead, i18n.resolvedLanguage, kind, page, permissionsLoaded, refreshKey, search, status]);

  useEffect(() => {
    if (!selectedId || !canRead) return;
    let active = true;
    setDetailLoading(true);
    setDetailError(null);
    const request = kind === "customers"
      ? inventoryApi.getCustomer(selectedId, { page: historyPage, limit: 10 })
      : inventoryApi.getSupplier(selectedId, { page: historyPage, limit: 10 });
    void request
      .then(async (result) => {
        if (!active) return;
        setDetail(result);
        if (kind === "customers") setCustomerPayments(await inventoryApi.getCustomerPayments(selectedId));
      })
      .catch((error: unknown) => {
        if (active) {
          setDetail(null);
          setDetailError(errorKey(kind, error));
        }
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => { active = false; };
  }, [canRead, historyPage, i18n.resolvedLanguage, kind, refreshKey, selectedId]);

  const customerColumns = useMemo<TableColumn<CustomerResponse>[]>(() => [
    {
      key: "name",
      header: t("customers.nameEnglish"),
      cell: (customer) => (
        <div className="party-name">
          <strong>{localizedName(customer.name, language)}</strong>
          <span>{customer.name.en} · {customer.name.ar}</span>
        </div>
      ),
    },
    {
      key: "contact",
      header: t("customers.phone"),
      cell: (customer) => (
        <div className="party-contact">
          <span dir="ltr">{customer.phone ?? "—"}</span>
          <span dir="ltr">{customer.email ?? "—"}</span>
        </div>
      ),
    },
    {
      key: "type",
      header: t("customers.type"),
      cell: (customer) => t(`customers.${customer.type}`),
    },
    {
      key: "purchases",
      header: t("customers.purchaseTotal"),
      cell: (customer) => (
        <div className="party-currency-list">
          {customer.summary.totalsByCurrency.length === 0
            ? "—"
            : customer.summary.totalsByCurrency.map((total) => (
                <span key={total.currency}>{formatCurrency(total.purchaseTotal, total.currency, language)}</span>
              ))}
        </div>
      ),
    },
    {
      key: "status",
      header: t("customers.status"),
      cell: (customer) => (
        <Badge tone={customer.status === "active" ? "positive" : "neutral"}>
          {t(`customers.${customer.status}`)}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: t("customers.actions"),
      cell: (customer) => (
        <div className="party-actions">
          <Button size="sm" variant="quiet" onClick={() => openDetails(customer.id)}>
            {t("customers.viewDetails")}
          </Button>
          {canWrite && <Button size="sm" variant="secondary" onClick={() => openEditor(customer)}>
            {t("customers.edit")}
          </Button>}
          {canWrite && customer.status === "active" && (
            <Button size="sm" variant="danger" onClick={() => void archive(customer)}>
              {t("customers.archiveAction")}
            </Button>
          )}
        </div>
      ),
    },
  ], [canWrite, language, t]);

  const supplierColumns = useMemo<TableColumn<SupplierResponse>[]>(() => [
    {
      key: "name",
      header: t("suppliers.nameEnglish"),
      cell: (supplier) => (
        <div className="party-name">
          <strong>{localizedName(supplier.name, language)}</strong>
          <span>{supplier.name.en} · {supplier.name.ar}</span>
        </div>
      ),
    },
    {
      key: "company",
      header: t("suppliers.contactName"),
      cell: (supplier) => (
        <div className="party-contact">
          <span>{supplier.companyName ? localizedName(supplier.companyName, language) : "—"}</span>
          <span>{supplier.contactName ?? "—"}</span>
        </div>
      ),
    },
    {
      key: "contact",
      header: t("suppliers.phone"),
      cell: (supplier) => (
        <div className="party-contact">
          <span dir="ltr">{supplier.phone ?? "—"}</span>
          <span dir="ltr">{supplier.email ?? "—"}</span>
        </div>
      ),
    },
    {
      key: "status",
      header: t("suppliers.status"),
      cell: (supplier) => (
        <Badge tone={supplier.status === "active" ? "positive" : "neutral"}>
          {t(`suppliers.${supplier.status}`)}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: t("suppliers.actions"),
      cell: (supplier) => (
        <div className="party-actions">
          <Button size="sm" variant="quiet" onClick={() => openDetails(supplier.id)}>
            {t("suppliers.details")}
          </Button>
          {canWrite && <Button size="sm" variant="secondary" onClick={() => openEditor(supplier)}>
            {t("suppliers.edit")}
          </Button>}
          {canWrite && supplier.status === "active" && (
            <Button size="sm" variant="danger" onClick={() => void archive(supplier)}>
              {t("suppliers.archiveAction")}
            </Button>
          )}
        </div>
      ),
    },
  ], [canWrite, language, t]);

  function openEditor(party: Party | null = null) {
    setEditing(party);
    setDialogOpen(true);
  }

  function openDetails(id: string) {
    setHistoryPage(1);
    setDetail(null);
    setSelectedId(id);
  }

  async function submitCustomerPayment(event: FormEvent) {
    event.preventDefault();
    if (!customerPayment.saleId || !customerPayment.amount) return;
    try {
      await inventoryApi.createCustomerPayment({
        idempotencyKey: `web-customer-payment-${crypto.randomUUID()}`,
        saleId: customerPayment.saleId,
        amount: Number(customerPayment.amount),
        method: customerPayment.method as "cash" | "bank-transfer" | "card" | "cheque" | "other",
        reference: customerPayment.reference || undefined,
      });
      setCustomerPayment({ saleId: "", amount: "", method: "cash", reference: "" });
      setNotice({ tone: "success", message: t("states.saved") });
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : t("inventory.requestFailed") });
    }
  }

  function closeEditor() {
    if (saving) return;
    setDialogOpen(false);
    setEditing(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    setSaving(true);
    try {
      if (kind === "customers") {
        const input = {
          name: { en: value("nameEn"), ar: value("nameAr") },
          type: value("type") as "individual" | "business",
          phone: value("phone"),
          email: value("email"),
          address: value("address"),
          notes: value("notes"),
        };
        if (editing && isCustomer(editing)) await inventoryApi.updateCustomer(editing.id, input);
        else await inventoryApi.createCustomer(input);
      } else {
        const companyEn = value("companyNameEn");
        const companyAr = value("companyNameAr");
        if ((companyEn || companyAr) && !(companyEn && companyAr)) {
          setNotice({ message: t("suppliers.companyNameIncomplete"), tone: "error" });
          setSaving(false);
          return;
        }
        const input = {
          name: { en: value("nameEn"), ar: value("nameAr") },
          companyName: companyEn && companyAr ? { en: companyEn, ar: companyAr } : null,
          contactName: value("contactName"),
          phone: value("phone"),
          email: value("email"),
          address: value("address"),
          companyRegistrationNumber: value("companyRegistrationNumber"),
          notes: value("notes"),
        };
        if (editing && !isCustomer(editing)) await inventoryApi.updateSupplier(editing.id, input);
        else await inventoryApi.createSupplier(input);
      }
      setDialogOpen(false);
      setEditing(null);
      setSelectedId(null);
      setDetail(null);
      setNotice({
        message: t(kind === "customers" ? "customers.saved" : "suppliers.saved"),
        tone: "success",
      });
      setRefreshKey((current) => current + 1);
    } catch (error) {
      setNotice({ message: t(errorKey(kind, error)), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function archive(party: Party) {
    const message = t(kind === "customers" ? "customers.confirmArchive" : "suppliers.confirmArchive");
    if (!window.confirm(message)) return;
    try {
      if (kind === "customers") await inventoryApi.archiveCustomer(party.id);
      else await inventoryApi.archiveSupplier(party.id);
      setSelectedId(null);
      setDetail(null);
      setNotice({
        message: t(kind === "customers" ? "customers.archivedSuccess" : "suppliers.archivedSuccess"),
        tone: "success",
      });
      setRefreshKey((current) => current + 1);
    } catch (error) {
      setNotice({ message: t(errorKey(kind, error)), tone: "error" });
    }
  }

  const customerRows = (pageData?.items ?? []).filter(isCustomer);
  const supplierRows = (pageData?.items ?? []).filter((party): party is SupplierResponse => !isCustomer(party));
  const detailCustomer = detail && "customer" in detail ? detail.customer : null;
  const detailSupplier = detail && "supplier" in detail ? detail.supplier : null;
  const customerHistoryPage = detail && "customer" in detail ? detail.transactions : null;
  const supplierDetailData = detail && "supplier" in detail ? detail : null;
  const historyTransactions = customerHistoryPage
    ? customerHistoryPage.items
    : [];
  const customerHistoryColumns: TableColumn<CustomerTransaction>[] = [
    { key: "invoice", header: t("customers.invoiceNumber"), cell: (entry) => entry.invoiceNumber },
    { key: "date", header: t("customers.date"), cell: (entry) => formatDate(entry.issuedAt, language) },
    { key: "total", header: t("customers.purchaseTotal"), cell: (entry) => formatCurrency(entry.total, entry.currency, language) },
    { key: "paid", header: t("customers.paidTotal"), cell: (entry) => formatCurrency(entry.paid, entry.currency, language) },
    { key: "due", header: t("customers.outstandingBalance"), cell: (entry) => formatCurrency(entry.outstandingBalance, entry.currency, language) },
    { key: "method", header: t("customers.paymentMethod"), cell: (entry) => t(`sales.${entry.paymentMethod}`) },
  ];
  const supplierHistory: SupplierTransaction[] =
    detail && "supplier" in detail ? detail.transactions.items : [];
  const supplierHistoryColumns: TableColumn<SupplierTransaction>[] = [
    { key: "reference", header: t("customers.invoiceNumber"), cell: (entry) => entry.reference },
    { key: "date", header: t("customers.date"), cell: (entry) => formatDate(entry.date, language) },
    { key: "amount", header: t("customers.purchaseTotal"), cell: (entry) => formatCurrency(entry.amount, entry.currency, language) },
    { key: "due", header: t("customers.outstandingBalance"), cell: (entry) => formatCurrency(entry.outstandingBalance, entry.currency, language) },
  ];

  return (
    <section className="parties-panel" dir={getTextDirection(language)}>
      {notice && <Toast message={notice.message} tone={notice.tone} onDismiss={() => setNotice(null)} />}
      {selectedId ? (
        <div className="party-detail">
          <div className="party-detail-heading">
            <Button variant="quiet" onClick={() => { setSelectedId(null); setDetail(null); }}>
              {t(isCustomerKind ? "customers.back" : "suppliers.back")}
            </Button>
            <div className="party-detail-actions">
              {detailCustomer && (
                <>
                  {canWrite && <Button variant="secondary" onClick={() => openEditor(detailCustomer)}>{t("customers.edit")}</Button>}
                  {canWrite && detailCustomer.status === "active" && (
                    <Button variant="danger" onClick={() => void archive(detailCustomer)}>{t("customers.archiveAction")}</Button>
                  )}
                </>
              )}
              {detailSupplier && (
                <>
                  {canWrite && <Button variant="secondary" onClick={() => openEditor(detailSupplier)}>{t("suppliers.edit")}</Button>}
                  {canWrite && detailSupplier.status === "active" && (
                    <Button variant="danger" onClick={() => void archive(detailSupplier)}>{t("suppliers.archiveAction")}</Button>
                  )}
                </>
              )}
            </div>
          </div>
          {detailLoading ? (
            <div className="party-loading" role="status">{t("states.loading")}…</div>
          ) : detailError ? (
            <div className="inventory-error" role="alert">{t(detailError)}</div>
          ) : detailCustomer ? (
            <>
              <header className="party-profile">
                <div>
                  <p className="party-eyebrow">{t("customers.details")}</p>
                  <h2>{localizedName(detailCustomer.name, language)}</h2>
                  <p>{detailCustomer.name.en} · {detailCustomer.name.ar}</p>
                </div>
                <Badge tone={detailCustomer.status === "active" ? "positive" : "neutral"}>
                  {t(`customers.${detailCustomer.status}`)}
                </Badge>
              </header>
              <dl className="party-contact-grid">
                <div><dt>{t("customers.type")}</dt><dd>{t(`customers.${detailCustomer.type}`)}</dd></div>
                <div><dt>{t("customers.phone")}</dt><dd dir="ltr">{detailCustomer.phone ?? "—"}</dd></div>
                <div><dt>{t("customers.email")}</dt><dd dir="ltr">{detailCustomer.email ?? "—"}</dd></div>
                <div><dt>{t("customers.address")}</dt><dd>{detailCustomer.address ?? "—"}</dd></div>
                {detailCustomer.notes && <div><dt>{t("customers.notes")}</dt><dd>{detailCustomer.notes}</dd></div>}
              </dl>
              <div className="party-metrics">
                <article><span>{t("customers.transactionCount")}</span><strong>{formatNumber(detailCustomer.summary.transactionCount, language)}</strong></article>
                {detailCustomer.summary.totalsByCurrency.map((total) => (
                  <article key={total.currency}>
                    <span>{t("customers.purchaseTotal")}</span>
                    <strong>{formatCurrency(total.purchaseTotal, total.currency, language)}</strong>
                    <small>{t("customers.outstandingBalance")}: {formatCurrency(total.outstandingBalance, total.currency, language)}</small>
                  </article>
                ))}
              </div>
              <form className="inventory-card" onSubmit={submitCustomerPayment}>
                <h3>{t("customers.recordPayment")}</h3>
                <Select label={t("customers.invoiceNumber")} value={customerPayment.saleId} onChange={(event) => setCustomerPayment((v) => ({ ...v, saleId: event.target.value }))} options={historyTransactions.map((transaction) => ({ value: transaction.id, label: transaction.invoiceNumber }))} />
                <Input label={t("customers.paymentAmount")} type="number" min="0.01" step="0.01" value={customerPayment.amount} onChange={(event) => setCustomerPayment((v) => ({ ...v, amount: event.target.value }))} />
                <Select label={t("customers.paymentMethod")} value={customerPayment.method} onChange={(event) => setCustomerPayment((v) => ({ ...v, method: event.target.value }))} options={["cash", "bank-transfer", "card", "cheque", "other"].map((method) => ({ value: method, label: method }))} />
                <Input label={t("customers.reference")} value={customerPayment.reference} onChange={(event) => setCustomerPayment((v) => ({ ...v, reference: event.target.value }))} />
                <Button type="submit">{t("customers.savePayment")}</Button>
              </form>
              {customerPayments && (
                <section className="party-history">
                  <h3>{t("customers.statement")}</h3>
                  <Table
                    caption={t("customers.statement")}
                    getRowKey={(row: any) => row.saleId}
                    columns={[
                      { key: "invoice", header: t("customers.invoiceNumber"), cell: (row: any) => row.invoiceNumber },
                      { key: "total", header: t("customers.purchaseTotal"), cell: (row: any) => `${row.total} ${row.currency}` },
                      { key: "paid", header: t("customers.paidTotal"), cell: (row: any) => `${row.paid} ${row.currency}` },
                      { key: "due", header: t("customers.outstandingBalance"), cell: (row: any) => `${row.outstandingBalance} ${row.currency}` },
                    ]}
                    rows={customerPayments.statement}
                  />
                </section>
              )}
              <section className="party-history">
                <h3>{t("customers.transactions")}</h3>
                <Table
                  caption={t("customers.transactions")}
                  columns={customerHistoryColumns}
                  rows={historyTransactions}
                  getRowKey={(transaction) => transaction.id}
                  emptyTitle={t("customers.noTransactions")}
                />
                {customerHistoryPage && customerHistoryPage.pages > 1 && (
                  <div className="inventory-pagination">
                    <Button variant="secondary" disabled={historyPage <= 1} onClick={() => setHistoryPage((current) => current - 1)}>{t("inventory.previousPage")}</Button>
                    <span>{t("inventory.pageOf", { page: customerHistoryPage.page, pages: customerHistoryPage.pages })}</span>
                    <Button variant="secondary" disabled={historyPage >= customerHistoryPage.pages} onClick={() => setHistoryPage((current) => current + 1)}>{t("inventory.nextPage")}</Button>
                  </div>
                )}
              </section>
            </>
          ) : detailSupplier ? (
            <>
              <header className="party-profile">
                <div>
                  <p className="party-eyebrow">{t("suppliers.details")}</p>
                  <h2>{localizedName(detailSupplier.name, language)}</h2>
                  <p>{detailSupplier.name.en} · {detailSupplier.name.ar}</p>
                </div>
                <Badge tone={detailSupplier.status === "active" ? "positive" : "neutral"}>
                  {t(`suppliers.${detailSupplier.status}`)}
                </Badge>
              </header>
              <dl className="party-contact-grid">
                <div><dt>{t("suppliers.companyEnglish")}</dt><dd>{detailSupplier.companyName ? localizedName(detailSupplier.companyName, language) : "—"}</dd></div>
                <div><dt>{t("suppliers.contactName")}</dt><dd>{detailSupplier.contactName ?? "—"}</dd></div>
                <div><dt>{t("suppliers.phone")}</dt><dd dir="ltr">{detailSupplier.phone ?? "—"}</dd></div>
                <div><dt>{t("suppliers.email")}</dt><dd dir="ltr">{detailSupplier.email ?? "—"}</dd></div>
                <div><dt>{t("suppliers.address")}</dt><dd>{detailSupplier.address ?? "—"}</dd></div>
                <div><dt>{t("suppliers.registrationNumber")}</dt><dd>{detailSupplier.companyRegistrationNumber ?? "—"}</dd></div>
                {detailSupplier.notes && <div><dt>{t("suppliers.notes")}</dt><dd>{detailSupplier.notes}</dd></div>}
              </dl>
              {supplierDetailData?.financialSummary && (
                <section className="party-metrics" aria-label={t("suppliers.transactions")}>
                  {supplierDetailData.financialSummary.totalsByCurrency.map((total) => (
                    <article key={total.currency}>
                      <span>{t("purchases.total")} · {total.currency}</span>
                      <strong>{formatCurrency(total.purchaseTotal, total.currency, language)}</strong>
                      <small>{t("purchases.paid")}: {formatCurrency(total.paidTotal, total.currency, language)}</small>
                      <small>{t("purchases.outstandingBalance")}: {formatCurrency(total.outstandingBalance, total.currency, language)}</small>
                    </article>
                  ))}
                </section>
              )}
              <section className="party-history">
                <h3>{t("suppliers.transactions")}</h3>
                <Table
                  caption={t("suppliers.transactions")}
                  columns={supplierHistoryColumns}
                  rows={supplierHistory}
                  getRowKey={(transaction) => transaction.id}
                  emptyTitle={t("suppliers.noTransactions")}
                />
              </section>
            </>
          ) : null}
        </div>
      ) : (
        <>
          <div className="party-toolbar">
            <Input
              label={t(isCustomerKind ? "customers.search" : "suppliers.search")}
              type="search"
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1); }}
            />
            <Select
              label={t(isCustomerKind ? "customers.status" : "suppliers.status")}
              value={status}
              onChange={(event) => { setStatus(event.target.value as "active" | "archived"); setPage(1); }}
              options={[
                { value: "active", label: t(isCustomerKind ? "customers.active" : "suppliers.active") },
                { value: "archived", label: t(isCustomerKind ? "customers.archived" : "suppliers.archived") },
              ]}
              placeholder={t(isCustomerKind ? "customers.allStatuses" : "suppliers.allStatuses")}
            />
            {canWrite && <Button onClick={() => openEditor()}>{t(isCustomerKind ? "customers.add" : "suppliers.add")}</Button>}
          </div>
          {loadError && <div className="inventory-error" role="alert">{t(loadError)}</div>}
          {loading && !pageData ? (
            <div className="party-loading" role="status">{t("states.loading")}…</div>
          ) : isCustomerKind ? (
            <Table
              caption={t("customers.title")}
              columns={customerColumns}
              rows={customerRows}
              getRowKey={(customer) => customer.id}
              emptyTitle={t("customers.noCustomers")}
              emptyDescription={t("states.emptyDescription")}
            />
          ) : (
            <Table
              caption={t("suppliers.title")}
              columns={supplierColumns}
              rows={supplierRows}
              getRowKey={(supplier) => supplier.id}
              emptyTitle={t("suppliers.noSuppliers")}
              emptyDescription={t("states.emptyDescription")}
            />
          )}
          {pageData && pageData.pages > 1 && (
            <div className="inventory-pagination">
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>{t("inventory.previousPage")}</Button>
              <span>{t("inventory.pageOf", { page: pageData.page, pages: pageData.pages })}</span>
              <Button variant="secondary" disabled={page >= pageData.pages} onClick={() => setPage((current) => current + 1)}>{t("inventory.nextPage")}</Button>
            </div>
          )}
        </>
      )}

      <Dialog
        open={dialogOpen}
        title={t(isCustomerKind
          ? editing ? "customers.edit" : "customers.add"
          : editing ? "suppliers.edit" : "suppliers.add")}
        onClose={closeEditor}
        className="party-dialog"
      >
        <form className="party-form" onSubmit={(event) => void submit(event)} key={`${kind}-${editing?.id ?? "new"}`}>
          <div className="party-form-grid">
            <Input name="nameEn" label={t(isCustomerKind ? "customers.nameEnglish" : "suppliers.nameEnglish")} required dir="ltr" defaultValue={editing?.name.en ?? ""} />
            <Input name="nameAr" label={t(isCustomerKind ? "customers.nameArabic" : "suppliers.nameArabic")} required dir="rtl" defaultValue={editing?.name.ar ?? ""} />
            {isCustomerKind ? (
              <>
                <Select
                  name="type"
                  label={t("customers.type")}
                  defaultValue={editing && isCustomer(editing) ? editing.type : "individual"}
                  options={[
                    { value: "individual", label: t("customers.individual") },
                    { value: "business", label: t("customers.business") },
                  ]}
                />
              </>
            ) : (
              <>
                <Input name="companyNameEn" label={t("suppliers.companyEnglish")} dir="ltr" defaultValue={editing && !isCustomer(editing) ? editing.companyName?.en ?? "" : ""} />
                <Input name="companyNameAr" label={t("suppliers.companyArabic")} dir="rtl" defaultValue={editing && !isCustomer(editing) ? editing.companyName?.ar ?? "" : ""} />
                <Input name="contactName" label={t("suppliers.contactName")} defaultValue={editing && !isCustomer(editing) ? editing.contactName ?? "" : ""} />
                <Input name="companyRegistrationNumber" label={t("suppliers.registrationNumber")} dir="ltr" defaultValue={editing && !isCustomer(editing) ? editing.companyRegistrationNumber ?? "" : ""} />
              </>
            )}
            <Input name="phone" label={t(isCustomerKind ? "customers.phone" : "suppliers.phone")} type="tel" dir="ltr" defaultValue={editing?.phone ?? ""} />
            <Input name="email" label={t(isCustomerKind ? "customers.email" : "suppliers.email")} type="email" dir="ltr" defaultValue={editing?.email ?? ""} />
            <Input name="address" label={t(isCustomerKind ? "customers.address" : "suppliers.address")} defaultValue={editing?.address ?? ""} />
            <label className="party-notes-field">
              <span>{t(isCustomerKind ? "customers.notes" : "suppliers.notes")}</span>
              <textarea name="notes" rows={3} defaultValue={editing?.notes ?? ""} />
            </label>
          </div>
          <div className="party-form-actions">
            <Button type="button" variant="secondary" onClick={closeEditor}>{t("actions.cancel")}</Button>
            <Button type="submit" loading={saving}>{t("actions.save")}</Button>
          </div>
        </form>
      </Dialog>
    </section>
  );
}
