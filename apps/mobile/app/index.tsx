import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  RefreshControl,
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
  type CategoryResponse,
  type InventoryMovementInput,
  type InventoryMovementResponse,
  type ProductResponse,
} from "@apex-pos/shared";
import { Badge, Button, Card, Dialog, EmptyState, Input, LoadingIndicator, Select, Toast } from "../components/ui";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { SalesScreen } from "../components/SalesScreen";
import { PartiesScreen } from "../components/PartiesScreen";
import { PurchasesScreen } from "../components/PurchasesScreen";
import { BusinessScreen } from "../components/BusinessScreen";
import {
  clearAccessToken,
  inventoryApi,
  readAccessToken,
  storeAccessToken,
  subscribeToSession,
} from "../src/inventory-api";
import { languageController } from "../src/i18n";
import { getFontFamily, useColors } from "../src/theme";

type ViewMode = "products" | "categories" | "stock" | "pos" | "invoices" | "customers" | "suppliers" | "purchases" | "expenses" | "returns" | "reports" | "settings";
type AuthError =
  | "auth.invalidCredentials"
  | "auth.rateLimited"
  | "auth.unavailable"
  | "inventory.invalidForm"
  | "inventory.requestFailed";
type ProductDraft = {
  sku: string;
  barcode: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  categoryId: string;
  purchasePrice: string;
  salePrice: string;
  cost: string;
  unit: string;
  quantity: string;
  initialStockReason: string;
  lowStockThreshold: string;
  status: "active" | "inactive";
};

const initialProduct: ProductDraft = {
  sku: "",
  barcode: "",
  nameEn: "",
  nameAr: "",
  descriptionEn: "",
  descriptionAr: "",
  categoryId: "",
  purchasePrice: "",
  salePrice: "",
  cost: "",
  unit: "piece",
  quantity: "0",
  initialStockReason: "",
  lowStockThreshold: "0",
  status: "active",
};

function errorKey(error: unknown):
  | "inventory.serverUnavailable"
  | "inventory.unauthorized"
  | "inventory.permissionDenied"
  | "inventory.stockConflict"
  | "inventory.categoryConflict"
  | "inventory.productArchived"
  | "inventory.skuRequired"
  | "inventory.invalidForm"
  | "inventory.requestFailed" {
  if (error instanceof Error && error.name === "ZodError") return "inventory.invalidForm";
  if (!(error instanceof InventoryApiError)) return "inventory.serverUnavailable";
  if (error.status === 401) return "inventory.unauthorized";
  if (error.status === 403) return "inventory.permissionDenied";
  if (error.code === "insufficient_stock") return "inventory.stockConflict";
  if (error.code === "category_has_products") return "inventory.categoryConflict";
  if (error.code === "product_archived") return "inventory.productArchived";
  if (error.code === "duplicate_sku_or_barcode") return "inventory.skuRequired";
  return "inventory.requestFailed";
}

function displayName(value: { en: string; ar: string }, language: string) {
  return language === "ar" ? value.ar : value.en;
}

function parseNumericInput(value: string) {
  return value.trim() === "" ? Number.NaN : Number(value);
}

function InventoryWorkspace({ onSignOut }: { onSignOut: () => void }) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const units = useUnitOptions();
  const language = languageController.getLanguage();
  const [view, setView] = useState<ViewMode>("products");
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [lowStock, setLowStock] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [categoryItems, setCategoryItems] = useState<CategoryResponse[]>([]);
  const [movements, setMovements] = useState<InventoryMovementResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<ReturnType<typeof errorKey> | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [dialog, setDialog] = useState<"product" | "category" | "movement" | null>(null);
  const [editingProduct, setEditingProduct] = useState<ProductResponse | null>(null);
  const [editingCategory, setEditingCategory] = useState<CategoryResponse | null>(null);
  const [movementProduct, setMovementProduct] = useState<ProductResponse | null>(null);
  const [draft, setDraft] = useState<ProductDraft>(initialProduct);
  const [categoryNameEn, setCategoryNameEn] = useState("");
  const [categoryNameAr, setCategoryNameAr] = useState("");
  const [movementType, setMovementType] = useState<InventoryMovementInput["type"]>("stock-in");
  const [movementQuantity, setMovementQuantity] = useState("");
  const [movementReason, setMovementReason] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (["pos", "invoices", "customers", "suppliers", "purchases", "expenses", "returns", "reports", "settings"].includes(view)) {
      setLoading(false);
      setLoadError(null);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const categoriesPage = await inventoryApi.listCategories({
        limit: 100,
        ...(view !== "categories" ? { active: true } : {}),
      });
      setCategories(categoriesPage.items);
      if (view === "categories") {
        const categoryPage = await inventoryApi.listCategories({ search, page, limit: 20 });
        setCategoryItems(categoryPage.items);
        setTotalPages(categoryPage.pages);
        setProducts([]);
      } else {
        const query = {
          search,
          ...(categoryId ? { categoryId } : {}),
          ...(statusFilter ? { status: statusFilter as "active" | "inactive" | "archived" } : {}),
          page,
          limit: 20,
        };
        const productPage =
          view === "stock"
            ? await inventoryApi.listInventory({ ...query, lowStock })
            : await inventoryApi.listProducts(query);
        setProducts(productPage.items);
        setTotalPages(productPage.pages);
        if (view === "stock") {
          setMovements((await inventoryApi.listMovements({ page: 1, limit: 20 })).items);
        }
      }
    } catch (error) {
      setLoadError(errorKey(error));
    } finally {
      setLoading(false);
    }
  }, [categoryId, lowStock, page, search, statusFilter, view]);

  useEffect(() => {
    void loadData();
  }, [i18n.resolvedLanguage, loadData]);

  const categoryOptions = useMemo(
    () => [
      { value: "", label: t("inventory.allCategories") },
      ...categories.map((category) => ({
        value: category.id,
        label: displayName(category.name, language),
      })),
    ],
    [categories, language, t],
  );
  const productCategoryOptions =
    editingProduct?.category && !categoryOptions.some((category) => category.value === editingProduct.categoryId)
      ? [
          ...categoryOptions,
          {
            value: editingProduct.categoryId ?? "",
            label: displayName(editingProduct.category.name, language),
          },
        ]
      : categoryOptions;

  function startProductEdit(product: ProductResponse | null) {
    setEditingProduct(product);
    setDraft(product
      ? {
          sku: product.sku,
          barcode: product.barcode,
          nameEn: product.name.en,
          nameAr: product.name.ar,
          descriptionEn: product.description.en,
          descriptionAr: product.description.ar,
          categoryId: product.categoryId ?? "",
          purchasePrice: String(product.purchasePrice),
          salePrice: String(product.salePrice),
          cost: String(product.cost),
          unit: product.unit,
          quantity: String(product.quantity),
          initialStockReason: "",
          lowStockThreshold: String(product.lowStockThreshold),
          status: product.status === "archived" ? "inactive" : product.status,
        }
      : initialProduct);
    setDialog("product");
  }

  function startCategoryEdit(category: CategoryResponse | null) {
    setEditingCategory(category);
    setCategoryNameEn(category?.name.en ?? "");
    setCategoryNameAr(category?.name.ar ?? "");
    setDialog("category");
  }

  function startMovement(product: ProductResponse) {
    setMovementProduct(product);
    setMovementType("stock-in");
    setMovementQuantity("");
    setMovementReason("");
    setDialog("movement");
  }

  function closeDialog() {
    if (saving) return;
    setDialog(null);
  }

  async function saveProduct() {
    const formProduct = {
      sku: draft.sku,
      barcode: draft.barcode,
      name: { en: draft.nameEn, ar: draft.nameAr },
      description: { en: draft.descriptionEn, ar: draft.descriptionAr },
      categoryId: draft.categoryId,
      purchasePrice: parseNumericInput(draft.purchasePrice),
      salePrice: parseNumericInput(draft.salePrice),
      cost: parseNumericInput(draft.cost),
      unit: draft.unit,
      lowStockThreshold: parseNumericInput(draft.lowStockThreshold),
      status: draft.status,
    };
    setSaving(true);
    try {
      if (editingProduct) {
        await inventoryApi.updateProduct(editingProduct.id, formProduct);
      } else {
        await inventoryApi.createProduct({
          ...formProduct,
          initialStock: parseNumericInput(draft.quantity),
          initialStockReason: draft.initialStockReason,
        });
      }
      setDialog(null);
      setNotice({ message: t("inventory.productSaved"), tone: "success" });
      await loadData();
    } catch (error) {
      setNotice({ message: t(errorKey(error)), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function saveCategory() {
    setSaving(true);
    try {
      const input = {
        name: { en: categoryNameEn, ar: categoryNameAr },
        active: editingCategory?.active ?? true,
      };
      if (editingCategory) await inventoryApi.updateCategory(editingCategory.id, input);
      else await inventoryApi.createCategory(input);
      setDialog(null);
      setNotice({ message: t("inventory.categorySaved"), tone: "success" });
      await loadData();
    } catch (error) {
      setNotice({ message: t(errorKey(error)), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function saveMovement() {
    if (!movementProduct) return;
    setSaving(true);
    try {
      await inventoryApi.createMovement(movementProduct.id, {
        type: movementType,
        quantity: parseNumericInput(movementQuantity),
        reason: movementReason,
      });
      setDialog(null);
      setNotice({ message: t("inventory.movementSaved"), tone: "success" });
      await loadData();
    } catch (error) {
      setNotice({ message: t(errorKey(error)), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  function confirmDeleteProduct(product: ProductResponse) {
    Alert.alert(t("inventory.delete"), t("inventory.confirmDelete"), [
      { text: t("actions.cancel"), style: "cancel" },
      {
        text: t("inventory.delete"),
        style: "destructive",
        onPress: () => {
          void inventoryApi.deleteProduct(product.id).then(async () => {
            setNotice({ message: t("inventory.productDeleted"), tone: "success" });
            await loadData();
          }).catch((error: unknown) => setNotice({ message: t(errorKey(error)), tone: "error" }));
        },
      },
    ]);
  }

  function confirmDeleteCategory(category: CategoryResponse) {
    Alert.alert(t("inventory.delete"), t("inventory.confirmDelete"), [
      { text: t("actions.cancel"), style: "cancel" },
      {
        text: t("inventory.delete"),
        style: "destructive",
        onPress: () => {
          void inventoryApi.deleteCategory(category.id).then(async () => {
            setNotice({ message: t("inventory.categoryDeactivated"), tone: "success" });
            await loadData();
          }).catch((error: unknown) => setNotice({ message: t(errorKey(error)), tone: "error" }));
        },
      },
    ]);
  }

  async function restoreProduct(product: ProductResponse) {
    try {
      await inventoryApi.restoreProduct(product.id);
      setNotice({ message: t("inventory.productRestored"), tone: "success" });
      await loadData();
    } catch (error) {
      setNotice({ message: t(errorKey(error)), tone: "error" });
    }
  }

  if (view === "pos" || view === "invoices") {
    return (
      <SalesScreen
        view={view}
        onNavigate={setView}
        onSignOut={onSignOut}
      />
    );
  }
  if (view === "customers" || view === "suppliers") {
    return (
      <PartiesScreen
        view={view}
        onNavigate={setView}
        onSignOut={onSignOut}
      />
    );
  }
  if (view === "purchases") {
    return <PurchasesScreen onNavigate={setView} onSignOut={onSignOut} />;
  }
  if (["expenses", "returns", "reports", "settings"].includes(view)) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.canvas }]}>
        <ScrollView contentContainerStyle={[styles.page, { direction: getTextDirection(language) }]}>
          <View style={styles.topbar}>
            <Text style={[styles.title, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("app.name")}</Text>
            <View style={styles.topbarActions}><Button variant="quiet" onPress={onSignOut}>{t("auth.signOut")}</Button><LanguageSwitcher /></View>
          </View>
          <View style={styles.tabs}>
            {(["expenses", "returns", "reports", "settings"] as const).map((item) => (
              <Pressable key={item} onPress={() => setView(item)} style={[styles.tab, { borderColor: view === item ? colors.brand : colors.border, backgroundColor: view === item ? colors.brand : colors.surface }]}>
                <Text style={{ color: view === item ? colors.onBrand : colors.text }}>{item}</Text>
              </Pressable>
            ))}
          </View>
          <BusinessScreen view={view as "expenses" | "returns" | "reports" | "settings"} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.canvas }]}>
      <ScrollView
        contentContainerStyle={[styles.page, { direction: getTextDirection(language) }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadData()} colors={[colors.brand]} />}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topbar}>
          <View style={styles.wordmark} accessibilityLabel={t("app.name")}>
            <View style={[styles.brandSymbol, { backgroundColor: colors.brandDeep }]}>
              <View style={[styles.brandBar, styles.brandBarOne, { backgroundColor: colors.coral }]} />
              <View style={[styles.brandBar, styles.brandBarTwo, { backgroundColor: colors.amber }]} />
              <View style={[styles.brandBar, styles.brandBarThree, { backgroundColor: colors.turquoise }]} />
              <View style={[styles.brandSpark, { backgroundColor: colors.amber }]} />
            </View>
            <View style={styles.brandName}>
              <Text style={[styles.brandMain, { color: colors.text, fontFamily: getFontFamily(language, "bold") }]}>APEX</Text>
              <Text style={[styles.brandProduct, { color: colors.textMuted, fontFamily: getFontFamily(language, "bold") }]}>POS</Text>
            </View>
          </View>
          <View style={styles.topbarActions}>
            <Button variant="quiet" onPress={onSignOut}>{t("auth.signOut")}</Button>
            <LanguageSwitcher />
          </View>
        </View>

        <View style={[styles.heading, { borderStartColor: colors.turquoise, backgroundColor: colors.surface }]}>
          <Text style={[styles.eyebrow, { color: colors.accent, fontFamily: getFontFamily(language, "semibold") }]}>{t("areas.inventory")}</Text>
          <Text style={[styles.title, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("inventory.title")}</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("inventory.subtitle")}</Text>
          <Button onPress={() => view === "categories" ? startCategoryEdit(null) : startProductEdit(null)}>
            {view === "categories" ? t("inventory.addCategory") : t("inventory.addProduct")}
          </Button>
        </View>

        <View style={styles.tabs}>
          {(["products", "categories", "stock", "pos", "invoices", "purchases", "expenses", "returns", "reports", "settings"] as const).map((item) => (
            <Pressable
              key={item}
              accessibilityRole="tab"
              accessibilityState={{ selected: view === item }}
              onPress={() => { setView(item); setPage(1); }}
              style={[
                styles.tab,
                { borderColor: view === item ? colors.brand : colors.border, backgroundColor: view === item ? colors.brand : colors.surface },
              ]}
            >
              <Text style={{ color: view === item ? colors.onBrand : colors.text, fontFamily: getFontFamily(language, "semibold") }}>
                {t(
                  item === "products" ? "inventory.products" :
                  item === "categories" ? "inventory.categories" :
                  item === "stock" ? "inventory.stock" :
                  item === "pos" ? "sales.checkout" :
                  item === "invoices" ? "sales.invoices" :
                  item === "purchases" ? "purchases.title" :
                  item === "expenses" ? "expenses.title" :
                  item === "returns" ? "returns.title" :
                  item === "reports" ? "reports.title" : "settings.title",
                )}
              </Text>
            </Pressable>
          ))}
        </View>

        <Input
          label={t("inventory.search")}
          value={search}
          onChangeText={(value) => { setSearch(value); setPage(1); }}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {view !== "categories" && (
          <>
            <Select
              label={t("inventory.category")}
              value={categoryId}
              options={categoryOptions}
              onChange={(value) => { setCategoryId(value); setPage(1); }}
            />
            <Select
              label={t("inventory.status")}
              value={statusFilter}
              options={[
                { value: "active", label: t("inventory.active") },
                { value: "inactive", label: t("inventory.inactive") },
                { value: "archived", label: t("inventory.archived") },
              ]}
              onChange={(value) => { setStatusFilter(value); setPage(1); }}
              placeholder={t("inventory.allStatuses")}
            />
          </>
        )}
        {view === "stock" && (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: lowStock }}
            onPress={() => { setLowStock((value) => !value); setPage(1); }}
            style={styles.lowStockToggle}
          >
            <View style={[styles.checkbox, { borderColor: colors.border, backgroundColor: lowStock ? colors.turquoise : colors.surface }]} />
            <Text style={{ color: colors.text, fontFamily: getFontFamily(language, "medium") }}>{t("inventory.lowStockOnly")}</Text>
          </Pressable>
        )}

        {notice && <Toast message={notice.message} tone={notice.tone} onDismiss={() => setNotice(null)} />}
        {loadError && (
          <Toast message={t(loadError)} tone="error" />
        )}
        {loading && products.length === 0 && categories.length === 0 ? (
          <LoadingIndicator />
        ) : loadError ? null : view === "categories" ? (
          categoryItems.length === 0 ? (
            <EmptyState title={t("inventory.noCategories")} description={t("states.emptyDescription")} />
          ) : categoryItems.map((category) => (
            <Card key={category.id} style={styles.listCard}>
              <View style={styles.rowBetween}>
                <View style={styles.flexContent}>
                  <Text style={[styles.cardTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{displayName(category.name, language)}</Text>
                  <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{category.name.en} · {category.name.ar}</Text>
                </View>
                <Badge tone={category.active ? "positive" : "neutral"}>{t(category.active ? "inventory.active" : "inventory.inactive")}</Badge>
              </View>
              <View style={styles.actions}>
                <Button variant="secondary" onPress={() => startCategoryEdit(category)}>{t("inventory.edit")}</Button>
                <Button variant="danger" onPress={() => confirmDeleteCategory(category)}>{t("inventory.delete")}</Button>
              </View>
            </Card>
          ))
        ) : (
          <>
            {products.length === 0 && !loading ? (
              <EmptyState title={t("inventory.noProducts")} description={t("states.emptyDescription")} />
            ) : products.map((product) => (
              <Card key={product.id} style={styles.listCard}>
                <View style={styles.rowBetween}>
                  <View style={styles.flexContent}>
                    <Text style={[styles.cardTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{displayName(product.name, language)}</Text>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{product.sku}{product.barcode ? ` · ${product.barcode}` : ""}</Text>
                  </View>
                  <Badge tone={product.status === "active" ? "brand" : "neutral"}>{t(product.status === "active" ? "inventory.active" : product.status === "inactive" ? "inventory.inactive" : "inventory.archived")}</Badge>
                </View>
                {product.category && (
                  <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{displayName(product.category.name, language)}</Text>
                )}
                <View style={styles.stockSummary}>
                  <View>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("inventory.salePrice")}</Text>
                    <Text style={[styles.value, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{formatCurrency(product.salePrice, "EGP", language)}</Text>
                  </View>
                  <View>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("inventory.quantity")}</Text>
                    <Text style={[styles.value, { color: product.quantity <= product.lowStockThreshold ? colors.warning : colors.text, fontFamily: getFontFamily(language, "semibold") }]}>
                      {formatNumber(product.quantity, language)} {product.unit}
                    </Text>
                  </View>
                  <View>
                    <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("inventory.lowStockThreshold")}</Text>
                    <Text style={[styles.value, { color: colors.text, fontFamily: getFontFamily(language) }]}>{formatNumber(product.lowStockThreshold, language)}</Text>
                  </View>
                </View>
                <View style={styles.actions}>
                  {product.status === "archived" ? (
                    <Button variant="secondary" onPress={() => void restoreProduct(product)}>{t("inventory.restore")}</Button>
                  ) : (
                    <>
                      <Button variant="secondary" onPress={() => startProductEdit(product)}>{t("inventory.edit")}</Button>
                      <Button onPress={() => startMovement(product)}>{t("inventory.recordMovement")}</Button>
                      <Button variant="danger" onPress={() => confirmDeleteProduct(product)}>{t("inventory.delete")}</Button>
                    </>
                  )}
                </View>
              </Card>
            ))}
            {view === "stock" && (
              <View style={[styles.historyPanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("inventory.recordMovement")}</Text>
                {movements.length === 0 ? (
                  <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("inventory.noMovements")}</Text>
                ) : movements.map((movement) => {
                  const product = products.find((entry) => entry.id === movement.productId);
                  return (
                    <View key={movement.id} style={[styles.historyRow, { borderTopColor: colors.border }]}>
                      <Text style={[styles.historyTitle, { color: colors.text, fontFamily: getFontFamily(language, "medium") }]}>
                        {product ? displayName(product.name, language) : movement.productId.slice(-6)}
                      </Text>
                      <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>
                        {t(movement.type === "stock-in" ? "inventory.stockIn" : movement.type === "stock-out" ? "inventory.stockOut" : movement.type === "sale" ? "inventory.saleMovement" : "inventory.adjustment")} · {formatNumber(movement.quantity, language)}
                      </Text>
                      <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{movement.type === "sale" ? movement.invoiceNumber ?? movement.reason : movement.reason}</Text>
                      <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{formatDate(movement.createdAt, language)}</Text>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
        {!loading && !loadError && totalPages > 1 && (
          <View style={styles.pagination}>
            <Button variant="secondary" disabled={page <= 1} onPress={() => setPage((value) => value - 1)}>{t("inventory.previousPage")}</Button>
            <Text style={[styles.meta, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("inventory.pageOf", { page, pages: totalPages })}</Text>
            <Button variant="secondary" disabled={page >= totalPages} onPress={() => setPage((value) => value + 1)}>{t("inventory.nextPage")}</Button>
          </View>
        )}
      </ScrollView>

      <Dialog
        visible={dialog === "product"}
        title={t(editingProduct ? "inventory.editProduct" : "inventory.addProduct")}
        onClose={closeDialog}
      >
        <ScrollView style={styles.dialogScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.form}>
            <Input label={t("inventory.sku")} value={draft.sku} onChangeText={(sku) => setDraft((state) => ({ ...state, sku }))} textDirection="ltr" autoCapitalize="characters" required />
            <Input label={t("inventory.barcode")} value={draft.barcode} onChangeText={(barcode) => setDraft((state) => ({ ...state, barcode }))} textDirection="ltr" keyboardType="number-pad" />
            <Input label={t("inventory.nameEnglish")} value={draft.nameEn} onChangeText={(nameEn) => setDraft((state) => ({ ...state, nameEn }))} textDirection="ltr" required />
            <Input label={t("inventory.nameArabic")} value={draft.nameAr} onChangeText={(nameAr) => setDraft((state) => ({ ...state, nameAr }))} textDirection="rtl" required />
            <Input label={t("inventory.descriptionEnglish")} value={draft.descriptionEn} onChangeText={(descriptionEn) => setDraft((state) => ({ ...state, descriptionEn }))} textDirection="ltr" />
            <Input label={t("inventory.descriptionArabic")} value={draft.descriptionAr} onChangeText={(descriptionAr) => setDraft((state) => ({ ...state, descriptionAr }))} textDirection="rtl" />
            <Select label={t("inventory.category")} value={draft.categoryId} options={productCategoryOptions.slice(1)} onChange={(categoryId) => setDraft((state) => ({ ...state, categoryId }))} placeholder={t("fields.chooseOption")} />
            <Select label={t("inventory.unit")} value={draft.unit} options={units} onChange={(unit) => setDraft((state) => ({ ...state, unit }))} />
            <Input label={t("inventory.purchasePrice")} value={draft.purchasePrice} onChangeText={(purchasePrice) => setDraft((state) => ({ ...state, purchasePrice }))} textDirection="ltr" keyboardType="decimal-pad" required />
            <Input label={t("inventory.salePrice")} value={draft.salePrice} onChangeText={(salePrice) => setDraft((state) => ({ ...state, salePrice }))} textDirection="ltr" keyboardType="decimal-pad" required />
            <Input label={t("inventory.cost")} value={draft.cost} onChangeText={(cost) => setDraft((state) => ({ ...state, cost }))} textDirection="ltr" keyboardType="decimal-pad" required />
            {!editingProduct && (
              <>
                <Input label={t("inventory.initialStock")} value={draft.quantity} onChangeText={(quantity) => setDraft((state) => ({ ...state, quantity }))} textDirection="ltr" keyboardType="decimal-pad" required />
                <Input label={t("inventory.initialStockReason")} value={draft.initialStockReason} onChangeText={(initialStockReason) => setDraft((state) => ({ ...state, initialStockReason }))} />
              </>
            )}
            <Input label={t("inventory.lowStockThreshold")} value={draft.lowStockThreshold} onChangeText={(lowStockThreshold) => setDraft((state) => ({ ...state, lowStockThreshold }))} textDirection="ltr" keyboardType="decimal-pad" required />
            <Select
              label={t("inventory.status")}
              value={draft.status}
              options={[
                { value: "active", label: t("inventory.active") },
                { value: "inactive", label: t("inventory.inactive") },
              ]}
              onChange={(status) => setDraft((state) => ({ ...state, status: status as ProductDraft["status"] }))}
            />
            <Button loading={saving} onPress={() => void saveProduct()}>{t("inventory.saveProduct")}</Button>
            <Button variant="secondary" onPress={closeDialog}>{t("actions.cancel")}</Button>
          </View>
        </ScrollView>
      </Dialog>

      <Dialog
        visible={dialog === "category"}
        title={t(editingCategory ? "inventory.editCategory" : "inventory.addCategory")}
        onClose={closeDialog}
      >
        <View style={styles.form}>
          <Input label={t("inventory.nameEnglish")} value={categoryNameEn} onChangeText={setCategoryNameEn} required />
          <Input label={t("inventory.nameArabic")} value={categoryNameAr} onChangeText={setCategoryNameAr} required />
          <Button loading={saving} onPress={() => void saveCategory()}>{t("inventory.saveCategory")}</Button>
          <Button variant="secondary" onPress={closeDialog}>{t("actions.cancel")}</Button>
        </View>
      </Dialog>

      <Dialog
        visible={dialog === "movement"}
        title={t("inventory.recordMovement")}
        onClose={closeDialog}
      >
        <View style={styles.form}>
          {movementProduct && (
            <Text style={[styles.cardTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>
              {displayName(movementProduct.name, language)}
            </Text>
          )}
          <Select
            label={t("inventory.movementType")}
            value={movementType}
            options={[
              { value: "stock-in", label: t("inventory.stockIn") },
              { value: "stock-out", label: t("inventory.stockOut") },
              { value: "adjustment", label: t("inventory.adjustment") },
            ]}
            onChange={(type) => setMovementType(type as InventoryMovementInput["type"])}
          />
          <Input label={t("inventory.movementQuantity")} value={movementQuantity} onChangeText={setMovementQuantity} keyboardType="decimal-pad" required />
          <Input label={t("inventory.reason")} value={movementReason} onChangeText={setMovementReason} maxLength={500} required />
          <Button loading={saving} onPress={() => void saveMovement()}>{t("inventory.saveMovement")}</Button>
          <Button variant="secondary" onPress={closeDialog}>{t("actions.cancel")}</Button>
        </View>
      </Dialog>
    </SafeAreaView>
  );
}

export default function InventoryScreen() {
  const { t } = useTranslation();
  const colors = useColors();
  const language = languageController.getLanguage();
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [initialError, setInitialError] = useState<AuthError | null>(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeToSession((token, expired) => {
      if (!active) return;
      setAuthenticated(Boolean(token));
      setSessionExpired(expired);
    });

    void (async () => {
      const token = await readAccessToken();
      if (!token) {
        if (active) setChecking(false);
        return;
      }
      try {
        await inventoryApi.currentUser();
        if (active) setAuthenticated(true);
      } catch (error) {
        if (error instanceof InventoryApiError && error.status === 401) {
          await clearAccessToken(true);
        } else {
          await clearAccessToken(false);
          if (active) setInitialError("auth.unavailable");
        }
      } finally {
        if (active) setChecking(false);
      }
    })();

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (checking) {
    return (
      <SafeAreaView style={[styles.authScreen, { backgroundColor: colors.canvas }]}>
        <LoadingIndicator label={t("auth.loadingSession")} />
      </SafeAreaView>
    );
  }
  if (!authenticated) {
    return (
      <SignInScreen
        initialError={initialError}
        sessionExpired={sessionExpired}
        onSignedIn={() => setAuthenticated(true)}
      />
    );
  }
  return <InventoryWorkspace onSignOut={() => { void clearAccessToken(false); }} />;
}

function SignInScreen({
  initialError,
  onSignedIn,
  sessionExpired,
}: {
  initialError: AuthError | null;
  onSignedIn: () => void;
  sessionExpired: boolean;
}) {
  const { t } = useTranslation();
  const colors = useColors();
  const language = languageController.getLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<AuthError | null>(initialError);

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      const session = await inventoryApi.login({ email, password });
      await storeAccessToken(session.accessToken);
      onSignedIn();
    } catch (loginError) {
      const message: AuthError = loginError instanceof InventoryApiError
        ? loginError.status === 401
          ? "auth.invalidCredentials"
          : loginError.status === 429
            ? "auth.rateLimited"
            : loginError.status >= 500
              ? "auth.unavailable"
              : "inventory.requestFailed"
        : loginError instanceof Error && loginError.name === "ZodError"
          ? "inventory.invalidForm"
          : "auth.unavailable";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={[styles.authScreen, { backgroundColor: colors.canvas }]}>
      <ScrollView
        contentContainerStyle={[styles.authPage, { direction: getTextDirection(language) }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.authTopbar}>
          <Text style={[styles.authBrand, { color: colors.brand, fontFamily: getFontFamily(language, "bold") }]}>APEX POS</Text>
          <LanguageSwitcher />
        </View>
        <Card style={styles.authCard}>
          <Text style={[styles.authTitle, { color: colors.text, fontFamily: getFontFamily(language, "semibold") }]}>{t("auth.title")}</Text>
          <Text style={[styles.authSubtitle, { color: colors.textMuted, fontFamily: getFontFamily(language) }]}>{t("auth.subtitle")}</Text>
          {sessionExpired && (
            <Text accessibilityRole="alert" style={[styles.authError, { color: colors.danger, fontFamily: getFontFamily(language) }]}>
              {t("auth.sessionExpired")}
            </Text>
          )}
          <Input
            label={t("auth.email")}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
          />
          <Input
            label={t("auth.password")}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
          />
          {error && (
            <Text accessibilityRole="alert" style={[styles.authError, { color: colors.danger, fontFamily: getFontFamily(language) }]}>
              {t(error)}
            </Text>
          )}
          <Button disabled={!email.trim() || !password} loading={submitting} onPress={() => void submit()}>
            {t("auth.signIn")}
          </Button>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function useUnitOptions() {
  const { t } = useTranslation();
  return [
    { value: "piece", label: t("inventory.unitPiece") },
    { value: "kg", label: t("inventory.unitKg") },
    { value: "g", label: t("inventory.unitGram") },
    { value: "liter", label: t("inventory.unitLiter") },
    { value: "meter", label: t("inventory.unitMeter") },
    { value: "pack", label: t("inventory.unitPack") },
  ];
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  authScreen: { flex: 1 },
  authPage: { flexGrow: 1, justifyContent: "center", gap: 20, paddingHorizontal: 20, paddingVertical: 24 },
  authTopbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  authBrand: { fontSize: 20, letterSpacing: 1.4 },
  authCard: { width: "100%", gap: 16 },
  authTitle: { fontSize: 24 },
  authSubtitle: { fontSize: 15, lineHeight: 24 },
  authError: { fontSize: 14, lineHeight: 22 },
  page: { flexGrow: 1, gap: 16, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 },
  topbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  topbarActions: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap", gap: 6 },
  wordmark: { flexDirection: "row", alignItems: "center", gap: 9, direction: "ltr" },
  brandSymbol: { position: "relative", width: 40, height: 40, overflow: "hidden", borderTopLeftRadius: 5, borderTopRightRadius: 14, borderBottomRightRadius: 5, borderBottomLeftRadius: 14 },
  brandBar: { position: "absolute", bottom: 8, width: 4, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  brandBarOne: { left: 10, height: 9 },
  brandBarTwo: { left: 18, height: 15 },
  brandBarThree: { left: 26, height: 22 },
  brandSpark: { position: "absolute", top: 8, right: 8, width: 4, height: 4, borderRadius: 2 },
  brandName: { flexDirection: "row", alignItems: "baseline", gap: 4 },
  brandMain: { fontSize: 13, letterSpacing: 1.4 },
  brandProduct: { fontSize: 9, letterSpacing: 1.5 },
  heading: { gap: 7, padding: 18, borderStartWidth: 4, borderRadius: 12 },
  eyebrow: { fontSize: 12 },
  title: { fontSize: 24, lineHeight: 34 },
  subtitle: { fontSize: 14, lineHeight: 22 },
  tabs: { flexDirection: "row", gap: 7 },
  tab: { minHeight: 44, flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 7, borderWidth: 1, borderRadius: 10 },
  lowStockToggle: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  checkbox: { width: 20, height: 20, borderWidth: 1, borderRadius: 5 },
  listCard: { gap: 13, padding: 15 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  flexContent: { flex: 1, gap: 4 },
  cardTitle: { fontSize: 16, lineHeight: 23 },
  meta: { fontSize: 12, lineHeight: 19 },
  stockSummary: { flexDirection: "row", justifyContent: "space-between", gap: 8, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#d9cdbd" },
  value: { marginTop: 3, fontSize: 14 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 7, paddingTop: 4 },
  pagination: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  historyPanel: { gap: 8, padding: 14, borderWidth: 1, borderRadius: 12 },
  sectionTitle: { marginBottom: 4, fontSize: 17 },
  historyRow: { gap: 3, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  historyTitle: { fontSize: 14 },
  dialogScroll: { maxHeight: 560 },
  form: { gap: 14, paddingBottom: 12 },
});
