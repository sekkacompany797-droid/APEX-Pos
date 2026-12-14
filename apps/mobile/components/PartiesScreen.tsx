import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import {
  formatCurrency,
  formatDate,
  formatNumber,
  getTextDirection,
  InventoryApiError,
  type CustomerDetailResponse,
  type CustomerResponse,
  type SupplierDetailResponse,
  type SupplierResponse,
} from "@apex-pos/shared";
import { Badge, Button, Card, Dialog, EmptyState, Input, LoadingIndicator, Select, Toast } from "./ui";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { inventoryApi } from "../src/inventory-api";
import { languageController } from "../src/i18n";
import { getFontFamily, useColors } from "../src/theme";

type PartyView = "customers" | "suppliers";
type AppView = "products" | "categories" | "stock" | "pos" | "invoices" | PartyView | "purchases";
type PartyDetail = CustomerDetailResponse | SupplierDetailResponse;
type PartyRecord = CustomerResponse | SupplierResponse;
type Draft = {
  nameEn: string;
  nameAr: string;
  type: "individual" | "business";
  companyEn: string;
  companyAr: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  registrationNumber: string;
  notes: string;
};

const emptyDraft: Draft = {
  nameEn: "",
  nameAr: "",
  type: "individual",
  companyEn: "",
  companyAr: "",
  contactName: "",
  phone: "",
  email: "",
  address: "",
  registrationNumber: "",
  notes: "",
};

function localizedName(value: { en: string; ar: string }, language: string) {
  return language === "ar" ? value.ar : value.en;
}

function isCustomerRecord(record: PartyRecord): record is CustomerResponse {
  return "type" in record;
}

type PartyErrorKey =
  | "customers.duplicateContact"
  | "suppliers.duplicateContact"
  | "customers.requestFailed"
  | "suppliers.requestFailed"
  | "inventory.permissionDenied"
  | "inventory.invalidForm";
type PartyNoticeKey =
  | PartyErrorKey
  | "customers.saved"
  | "suppliers.saved"
  | "customers.archivedSuccess"
  | "suppliers.archivedSuccess"
  | "suppliers.companyNameIncomplete";

function getErrorKey(error: unknown, view: PartyView): PartyErrorKey {
  if (error instanceof InventoryApiError && error.code === "duplicate_contact") {
    return view === "customers" ? "customers.duplicateContact" : "suppliers.duplicateContact";
  }
  if (error instanceof InventoryApiError && (error.status === 401 || error.status === 403)) {
    return "inventory.permissionDenied";
  }
  if (error instanceof Error && error.name === "ZodError") return "inventory.invalidForm";
  return view === "customers" ? "customers.requestFailed" : "suppliers.requestFailed";
}

export function PartiesScreen({
  onNavigate,
  onSignOut,
  view,
}: {
  view: PartyView;
  onNavigate: (view: AppView) => void;
  onSignOut: () => void;
}) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const language = languageController.getLanguage();
  const [customers, setCustomers] = useState<CustomerResponse[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierResponse[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"active" | "archived">("active");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<PartyErrorKey | null>(null);
  const [detail, setDetail] = useState<PartyDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<PartyErrorKey | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PartyRecord | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [saving, setSaving] = useState(false);
  const [canRead, setCanRead] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const [notice, setNotice] = useState<{ key: PartyNoticeKey; tone: "success" | "error" } | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [paymentSaleId, setPaymentSaleId] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentReference, setPaymentReference] = useState("");

  const isCustomer = view === "customers";
  const prefix = isCustomer ? "customers" : "suppliers";
  const rows: PartyRecord[] = isCustomer ? customers : suppliers;
  const statusOptions = useMemo(() => [
    { value: "active", label: t(isCustomer ? "customers.active" : "suppliers.active") },
    { value: "archived", label: t(isCustomer ? "customers.archived" : "suppliers.archived") },
  ], [prefix, t]);

  useEffect(() => {
    let active = true;
    void inventoryApi.currentUser()
      .then((user) => {
        if (!active) return;
        setCanRead(user.permissions.includes(`${prefix}:read`));
        setCanWrite(user.permissions.includes(`${prefix}:write`));
      })
      .catch(() => {
        if (active) {
          setCanRead(false);
          setCanWrite(false);
        }
      });
    return () => { active = false; };
  }, [prefix]);

  useEffect(() => {
    if (!canRead) {
      setLoading(false);
      setLoadError("inventory.permissionDenied");
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setLoadError(null);
      const query = { search: search.trim() || undefined, status, page, limit: 20 };
      void (async () => {
        try {
          if (isCustomer) {
            const result = await inventoryApi.listCustomers(query);
            if (active) {
              setCustomers(result.items);
              setPages(result.pages);
            }
          } else {
            const result = await inventoryApi.listSuppliers(query);
            if (active) {
              setSuppliers(result.items);
              setPages(result.pages);
            }
          }
        } catch (error) {
          if (active) {
            setCustomers([]);
            setSuppliers([]);
            setPages(0);
            setLoadError(getErrorKey(error, view));
          }
        } finally {
          if (active) setLoading(false);
        }
      })();
    }, search.trim() ? 200 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [canRead, isCustomer, page, refreshVersion, search, status, view]);

  useEffect(() => {
    if (!selectedId || !canRead) {
      setDetail(null);
      return;
    }
    let active = true;
    setDetailLoading(true);
    setDetailError(null);
    const request = isCustomer
      ? inventoryApi.getCustomer(selectedId, { page: historyPage, limit: 10 })
      : inventoryApi.getSupplier(selectedId, { page: historyPage, limit: 10 });
    void request
      .then((result) => {
        if (active) setDetail(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setDetail(null);
          setDetailError(getErrorKey(error, view));
        }
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => { active = false; };
  }, [canRead, historyPage, isCustomer, selectedId, view, refreshVersion]);

  function startCreate() {
    setEditing(null);
    setDraft(emptyDraft);
    setDialogOpen(true);
  }

  function startEdit(record: PartyRecord) {
    setEditing(record);
    const supplier = isCustomerRecord(record) ? null : record;
    setDraft({
      nameEn: record.name.en,
      nameAr: record.name.ar,
      type: isCustomerRecord(record) ? record.type : "individual",
      companyEn: supplier?.companyName?.en ?? "",
      companyAr: supplier?.companyName?.ar ?? "",
      contactName: supplier?.contactName ?? "",
      phone: record.phone ?? "",
      email: record.email ?? "",
      address: record.address ?? "",
      registrationNumber: supplier?.companyRegistrationNumber ?? "",
      notes: record.notes ?? "",
    });
    setDialogOpen(true);
  }

  async function saveParty() {
    if (!canWrite || saving) return;
    if (!isCustomer && Boolean(draft.companyEn.trim() || draft.companyAr.trim()) &&
      !(draft.companyEn.trim() && draft.companyAr.trim())) {
      setNotice({ key: "suppliers.companyNameIncomplete", tone: "error" });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      if (isCustomer) {
        const input = {
          name: { en: draft.nameEn, ar: draft.nameAr },
          type: draft.type,
          phone: draft.phone,
          email: draft.email,
          address: draft.address,
          notes: draft.notes,
        };
        if (editing) await inventoryApi.updateCustomer(editing.id, input);
        else await inventoryApi.createCustomer(input);
      } else {
        const hasCompanyName = Boolean(draft.companyEn.trim() || draft.companyAr.trim());
        const input = {
          name: { en: draft.nameEn, ar: draft.nameAr },
          companyName: hasCompanyName ? { en: draft.companyEn, ar: draft.companyAr } : null,
          contactName: draft.contactName,
          phone: draft.phone,
          email: draft.email,
          address: draft.address,
          companyRegistrationNumber: draft.registrationNumber,
          notes: draft.notes,
        };
        if (editing) await inventoryApi.updateSupplier(editing.id, input);
        else await inventoryApi.createSupplier(input);
      }
      setDialogOpen(false);
      setNotice({ key: isCustomer ? "customers.saved" : "suppliers.saved", tone: "success" });
      setRefreshVersion((current) => current + 1);
    } catch (error) {
      setNotice({ key: getErrorKey(error, view), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  function archiveParty(record: PartyRecord) {
    Alert.alert(
      t(isCustomer ? "customers.confirmArchive" : "suppliers.confirmArchive"),
      undefined,
      [
        { text: t("actions.cancel"), style: "cancel" },
        {
          text: t(isCustomer ? "customers.archiveAction" : "suppliers.archiveAction"),
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                if (isCustomer) await inventoryApi.archiveCustomer(record.id);
                else await inventoryApi.archiveSupplier(record.id);
                setSelectedId(null);
                setNotice({ key: isCustomer ? "customers.archivedSuccess" : "suppliers.archivedSuccess", tone: "success" });
                setRefreshVersion((current) => current + 1);
              } catch (error) {
                setNotice({ key: getErrorKey(error, view), tone: "error" });
              }
            })();
          },
        },
      ],
      { cancelable: true },
    );
  }

  const selectedRecord = rows.find((record) => record.id === selectedId) ?? null;
  const customerDetail = isCustomer && detail && "customer" in detail ? detail : null;
  const supplierDetail = !isCustomer && detail && "supplier" in detail ? detail : null;

  async function submitCustomerPayment() {
    if (!paymentSaleId || !paymentAmount) return;
    try {
      await inventoryApi.createCustomerPayment({
        idempotencyKey: `mobile-customer-payment-${Date.now()}`,
        saleId: paymentSaleId,
        amount: Number(paymentAmount),
        method: "cash",
        reference: paymentReference || undefined,
      });
      setPaymentSaleId("");
      setPaymentAmount("");
      setPaymentReference("");
      setRefreshVersion((value) => value + 1);
      setNotice({ key: "customers.saved", tone: "success" });
    } catch (error) {
      setNotice({ key: getErrorKey(error, "customers"), tone: "error" });
    }
  }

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

        <View style={[styles.heading, { backgroundColor: colors.surface, borderStartColor: isCustomer ? colors.turquoise : colors.accent }]}>
          <Text style={[styles.eyebrow, { color: isCustomer ? colors.turquoise : colors.accent, fontFamily: getFontFamily(language, "semibold") }]}>
            {t(isCustomer ? "areas.customers" : "areas.suppliers")}
          </Text>
          <Text style={[styles.title, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t(isCustomer ? "customers.title" : "suppliers.title")}</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t(isCustomer ? "customers.subtitle" : "suppliers.subtitle")}</Text>
        </View>

        <View style={styles.tabs}>
          {(["pos", "invoices", "customers", "suppliers", "purchases"] as const).map((item) => {
            const active = item === view;
            return (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => onNavigate(item)}
                style={[styles.tab, { backgroundColor: active ? colors.brand : colors.surface, borderColor: colors.border }]}
              >
                <Text style={{ color: active ? colors.onBrand : colors.text, fontFamily: getFontFamily(language, "semibold") }}>
                  {t(item === "pos" ? "sales.title" : item === "invoices" ? "sales.invoiceHistory" : item === "customers" ? "areas.customers" : item === "suppliers" ? "areas.suppliers" : "areas.purchases")}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {notice && <Toast message={t(notice.key)} tone={notice.tone} onDismiss={() => setNotice(null)} />}

        {selectedId ? (
          <Card style={styles.panel}>
            <View style={styles.rowBetween}>
              <Button variant="quiet" onPress={() => setSelectedId(null)}>{t(isCustomer ? "customers.back" : "suppliers.back")}</Button>
              {selectedRecord && canWrite && selectedRecord.status === "active" && (
                <View style={styles.actionRow}>
                  <Button variant="secondary" onPress={() => startEdit(selectedRecord)}>{t(isCustomer ? "customers.edit" : "suppliers.edit")}</Button>
                  <Button variant="danger" onPress={() => archiveParty(selectedRecord)}>{t(isCustomer ? "customers.archiveAction" : "suppliers.archiveAction")}</Button>
                </View>
              )}
            </View>
            {detailLoading ? <LoadingIndicator /> : detailError ? <Toast message={t(detailError)} tone="error" /> : customerDetail ? (
              <>
                <View style={styles.rowBetween}>
                  <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{localizedName(customerDetail.customer.name, language)}</Text>
                  <Badge tone={customerDetail.customer.status === "active" ? "positive" : "neutral"}>{t(customerDetail.customer.status === "active" ? "customers.active" : "customers.archived")}</Badge>
                </View>
                <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>
                  {t(customerDetail.customer.type === "individual" ? "customers.individual" : "customers.business")} · {[customerDetail.customer.phone, customerDetail.customer.email].filter(Boolean).join(" · ")}
                </Text>
                {customerDetail.customer.address && <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("customers.address")}: {customerDetail.customer.address}</Text>}
                {customerDetail.customer.notes && <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("customers.notes")}: {customerDetail.customer.notes}</Text>}
                <View style={styles.metrics}>
                  <SummaryMetric label={t("customers.transactionCount")} value={formatNumber(customerDetail.customer.summary.transactionCount, language)} />
                  {customerDetail.customer.summary.totalsByCurrency.map((total) => (
                    <SummaryMetric key={total.currency} label={`${t("customers.purchaseTotal")} · ${total.currency}`} value={formatCurrency(total.purchaseTotal, total.currency, language)} />
                  ))}
                  {customerDetail.customer.summary.totalsByCurrency.map((total) => (
                    <SummaryMetric key={`balance-${total.currency}`} label={`${t("customers.outstandingBalance")} · ${total.currency}`} value={formatCurrency(total.outstandingBalance, total.currency, language)} />
                  ))}
                </View>
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("customers.transactions")}</Text>
                {customerDetail.transactions.items.length ? customerDetail.transactions.items.map((transaction) => (
                  <View key={transaction.id} style={[styles.transaction, { borderBottomColor: colors.border }]}>
                    <View style={styles.flexContent}>
                      <Text style={[styles.itemName, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{transaction.invoiceNumber}</Text>
                      <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{formatDate(transaction.issuedAt, language, { dateStyle: "medium" })} · {t(`sales.${transaction.paymentMethod}`)}</Text>
                    </View>
                    <View>
                      <Text style={[styles.value, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{formatCurrency(transaction.total, transaction.currency, language)}</Text>
                      {transaction.outstandingBalance > 0 && <Text style={[styles.meta, { color: colors.warning, fontFamily: getFontFamily(language) }]}>{t("customers.outstandingBalance")}: {formatCurrency(transaction.outstandingBalance, transaction.currency, language)}</Text>}
                    </View>
                  </View>
                )) : <EmptyState title={t("customers.noTransactions")} description={t("states.emptyDescription")} />}
                {canWrite && (
                  <Card>
                    <Text style={[styles.sectionTitle, { color: colors.text }]}>{t("customers.recordPayment")}</Text>
                    <Select
                      label={t("customers.invoiceNumber")}
                      value={paymentSaleId}
                      onChange={setPaymentSaleId}
                      options={customerDetail.transactions.items.map((transaction) => ({ value: transaction.id, label: transaction.invoiceNumber }))}
                    />
                    <Input label={t("customers.paymentAmount")} value={paymentAmount} onChangeText={setPaymentAmount} keyboardType="decimal-pad" />
                    <Input label={t("customers.reference")} value={paymentReference} onChangeText={setPaymentReference} />
                    <Button onPress={() => void submitCustomerPayment()}>{t("customers.savePayment")}</Button>
                  </Card>
                )}
                {customerDetail.transactions.pages > 1 && (
                  <View style={styles.pagination}>
                    <Button variant="secondary" disabled={historyPage <= 1} onPress={() => setHistoryPage((current) => current - 1)}>{t("inventory.previousPage")}</Button>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("inventory.pageOf", { page: formatNumber(historyPage, language), pages: formatNumber(customerDetail.transactions.pages, language) })}</Text>
                    <Button variant="secondary" disabled={historyPage >= customerDetail.transactions.pages} onPress={() => setHistoryPage((current) => current + 1)}>{t("inventory.nextPage")}</Button>
                  </View>
                )}
              </>
            ) : supplierDetail ? (
              <>
                <View style={styles.rowBetween}>
                  <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{localizedName(supplierDetail.supplier.name, language)}</Text>
                  <Badge tone={supplierDetail.supplier.status === "active" ? "positive" : "neutral"}>{t(supplierDetail.supplier.status === "active" ? "suppliers.active" : "suppliers.archived")}</Badge>
                </View>
                {supplierDetail.supplier.companyName && <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{localizedName(supplierDetail.supplier.companyName, language)}</Text>}
                <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>
                  {[supplierDetail.supplier.contactName, supplierDetail.supplier.phone, supplierDetail.supplier.email].filter(Boolean).join(" · ")}
                </Text>
                {supplierDetail.supplier.address && <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("suppliers.address")}: {supplierDetail.supplier.address}</Text>}
                {supplierDetail.supplier.companyRegistrationNumber && <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("suppliers.registrationNumber")}: {supplierDetail.supplier.companyRegistrationNumber}</Text>}
                {supplierDetail.supplier.notes && <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("suppliers.notes")}: {supplierDetail.supplier.notes}</Text>}
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("suppliers.transactions")}</Text>
                {supplierDetail.financialSummary?.totalsByCurrency.map((total) => (
                  <View key={total.currency} style={[styles.metric, { backgroundColor: colors.surfaceMuted }]}>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("purchases.total")} · {total.currency}</Text>
                    <Text style={[styles.value, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{formatCurrency(total.purchaseTotal, total.currency, language)}</Text>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("purchases.paid")}: {formatCurrency(total.paidTotal, total.currency, language)}</Text>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("purchases.outstandingBalance")}: {formatCurrency(total.outstandingBalance, total.currency, language)}</Text>
                  </View>
                ))}
                {supplierDetail.transactions.items.length ? supplierDetail.transactions.items.map((transaction) => (
                  <View key={transaction.id} style={[styles.transaction, { borderBottomColor: colors.border }]}>
                    <View style={styles.flexContent}>
                      <Text style={[styles.itemName, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{transaction.reference}</Text>
                      <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{formatDate(transaction.date, language, { dateStyle: "medium" })} · {t(transaction.type === "purchase" ? "purchases.invoiceHistory" : "purchases.recordPayment")} · {transaction.description}</Text>
                    </View>
                    <Text style={[styles.value, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{formatCurrency(transaction.amount, transaction.currency, language)}</Text>
                  </View>
                )) : <EmptyState title={t("suppliers.noTransactions")} description={t("states.emptyDescription")} />}
                {supplierDetail.transactions.pages > 1 && (
                  <View style={styles.pagination}>
                    <Button variant="secondary" disabled={historyPage <= 1} onPress={() => setHistoryPage((current) => current - 1)}>{t("inventory.previousPage")}</Button>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("inventory.pageOf", { page: formatNumber(historyPage, language), pages: formatNumber(supplierDetail.transactions.pages, language) })}</Text>
                    <Button variant="secondary" disabled={historyPage >= supplierDetail.transactions.pages} onPress={() => setHistoryPage((current) => current + 1)}>{t("inventory.nextPage")}</Button>
                  </View>
                )}
              </>
            ) : null}
          </Card>
        ) : (
          <Card style={styles.panel}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t(isCustomer ? "customers.title" : "suppliers.title")}</Text>
              {canWrite && <Button onPress={startCreate}>{t(isCustomer ? "customers.add" : "suppliers.add")}</Button>}
            </View>
            <Input label={t(isCustomer ? "customers.search" : "suppliers.search")} value={search} onChangeText={(value) => { setSearch(value); setPage(1); }} autoCapitalize="none" />
            <Select label={t(isCustomer ? "customers.status" : "suppliers.status")} value={status} options={statusOptions} onChange={(value) => { setStatus(value as "active" | "archived"); setPage(1); }} />
            {loadError && <Toast message={t(loadError)} tone="error" />}
            {loading ? <LoadingIndicator /> : rows.length ? rows.map((record) => (
              <Pressable key={record.id} onPress={() => { setHistoryPage(1); setSelectedId(record.id); }} accessibilityRole="button">
                <View style={[styles.partyRow, { borderBottomColor: colors.border }]}>
                  <View style={styles.flexContent}>
                    <Text style={[styles.itemName, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{localizedName(record.name, language)}</Text>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>
                      {record.phone ?? record.email ?? (isCustomerRecord(record) ? t(record.type === "individual" ? "customers.individual" : "customers.business") : record.companyName ? localizedName(record.companyName, language) : "")}
                    </Text>
                  </View>
                  <View style={styles.rowEnd}>
                    <Badge tone={record.status === "active" ? "positive" : "neutral"}>{t(record.status === "active" ? (isCustomer ? "customers.active" : "suppliers.active") : (isCustomer ? "customers.archived" : "suppliers.archived"))}</Badge>
                    {isCustomerRecord(record) && <Text style={[styles.meta, { color: colors.brand, fontFamily: getFontFamily(language, "semibold") }]}>{formatNumber(record.summary.transactionCount, language)} · {t("customers.transactions")}</Text>}
                  </View>
                </View>
              </Pressable>
            )) : !loadError ? <EmptyState title={t(isCustomer ? "customers.noCustomers" : "suppliers.noSuppliers")} description={t("states.emptyDescription")} /> : null}
            {pages > 1 && (
              <View style={styles.pagination}>
                <Button variant="secondary" disabled={page <= 1} onPress={() => setPage((current) => current - 1)}>{t("inventory.previousPage")}</Button>
                <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{formatNumber(page, language)} / {formatNumber(pages, language)}</Text>
                <Button variant="secondary" disabled={page >= pages} onPress={() => setPage((current) => current + 1)}>{t("inventory.nextPage")}</Button>
              </View>
            )}
          </Card>
        )}
      </ScrollView>

      <Dialog
        visible={dialogOpen}
        title={t(editing
          ? (isCustomer ? "customers.edit" : "suppliers.edit")
          : (isCustomer ? "customers.add" : "suppliers.add"))}
        onClose={() => setDialogOpen(false)}
      >
        <ScrollView style={styles.form} keyboardShouldPersistTaps="handled">
          <Input label={t(isCustomer ? "customers.nameEnglish" : "suppliers.nameEnglish")} value={draft.nameEn} onChangeText={(value) => setDraft((current) => ({ ...current, nameEn: value }))} required />
          <Input label={t(isCustomer ? "customers.nameArabic" : "suppliers.nameArabic")} value={draft.nameAr} onChangeText={(value) => setDraft((current) => ({ ...current, nameAr: value }))} required />
          {isCustomer ? (
            <Select
              label={t("customers.type")}
              value={draft.type}
              options={[
                { value: "individual", label: t("customers.individual") },
                { value: "business", label: t("customers.business") },
              ]}
              onChange={(value) => setDraft((current) => ({ ...current, type: value as Draft["type"] }))}
            />
          ) : (
            <>
              <Input label={t("suppliers.companyEnglish")} value={draft.companyEn} onChangeText={(value) => setDraft((current) => ({ ...current, companyEn: value }))} />
              <Input label={t("suppliers.companyArabic")} value={draft.companyAr} onChangeText={(value) => setDraft((current) => ({ ...current, companyAr: value }))} />
              <Input label={t("suppliers.contactName")} value={draft.contactName} onChangeText={(value) => setDraft((current) => ({ ...current, contactName: value }))} />
              <Input label={t("suppliers.registrationNumber")} value={draft.registrationNumber} onChangeText={(value) => setDraft((current) => ({ ...current, registrationNumber: value }))} />
            </>
          )}
          <Input label={t(isCustomer ? "customers.phone" : "suppliers.phone")} value={draft.phone} onChangeText={(value) => setDraft((current) => ({ ...current, phone: value }))} keyboardType="phone-pad" textDirection="ltr" />
          <Input label={t(isCustomer ? "customers.email" : "suppliers.email")} value={draft.email} onChangeText={(value) => setDraft((current) => ({ ...current, email: value }))} keyboardType="email-address" autoCapitalize="none" textDirection="ltr" />
          <Input label={t(isCustomer ? "customers.address" : "suppliers.address")} value={draft.address} onChangeText={(value) => setDraft((current) => ({ ...current, address: value }))} multiline />
          <Input label={t(isCustomer ? "customers.notes" : "suppliers.notes")} value={draft.notes} onChangeText={(value) => setDraft((current) => ({ ...current, notes: value }))} multiline />
          <Button loading={saving} onPress={() => void saveParty()}>{t("actions.save")}</Button>
        </ScrollView>
      </Dialog>
    </SafeAreaView>
  );
}

function SummaryMetric({ label, value }: { label: string; value: string }) {
  const colors = useColors();
  const language = languageController.getLanguage();
  return (
    <View style={[styles.metric, { backgroundColor: colors.surfaceMuted }]}>
      <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{label}</Text>
      <Text style={[styles.value, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  topbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  topbarActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  wordmark: { fontSize: 20, letterSpacing: 0.6 },
  heading: { padding: 18, borderStartWidth: 4, gap: 5 },
  eyebrow: { fontSize: 12, textTransform: "uppercase", letterSpacing: 0.8 },
  title: { fontSize: 24 },
  subtitle: { fontSize: 14, lineHeight: 21 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tab: { minHeight: 44, justifyContent: "center", paddingHorizontal: 13, borderWidth: 1, borderRadius: 9 },
  panel: { padding: 16, gap: 14 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowEnd: { alignItems: "flex-end", gap: 5 },
  actionRow: { flexDirection: "row", gap: 8 },
  flexContent: { flex: 1, gap: 3 },
  sectionTitle: { fontSize: 18 },
  itemName: { fontSize: 15 },
  meta: { fontSize: 12, lineHeight: 18 },
  value: { fontSize: 14 },
  partyRow: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  transaction: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  metric: { minWidth: "46%", flexGrow: 1, padding: 11, gap: 4, borderRadius: 8 },
  pagination: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 8 },
  form: { maxHeight: 560, paddingHorizontal: 16, paddingVertical: 12 },
});
