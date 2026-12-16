import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  formatCurrency,
  formatDate,
  formatNumber,
  createIdempotencyKey,
  getTextDirection,
  InventoryApiError,
  type CategoryResponse,
  type InventoryMovementInput,
  type InventoryMovementResponse,
  type PaginatedResponse,
  type ProductResponse,
  type AuthUser,
} from "@apex-pos/shared";
import { Badge, Button, Dialog, Input, Select, Table, Toast } from "./components";
import { LanguageSwitcher } from "./components/LanguageSwitcher";
import { SalesPanel } from "./SalesPanel";
import { PartiesPanel } from "./PartiesPanel";
import { PurchasesPanel } from "./PurchasesPanel";
import { BusinessPanel } from "./BusinessPanel";
import { inventoryApi } from "./inventory-api";
import { UsersPanel } from "./UsersPanel";
import { languageController } from "./i18n";
import "./inventory.css";

type View = "products" | "categories" | "stock" | "pos" | "invoices" | "customers" | "suppliers" | "purchases" | "expenses" | "returns" | "reports" | "settings" | "users";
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
  lowStockThreshold: string;
  status: "active" | "inactive";
};

const emptyProduct: ProductDraft = {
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
  lowStockThreshold: "0",
  status: "active",
};

function localizedName(value: { en: string; ar: string }, language: string) {
  return language === "ar" ? value.ar : value.en;
}

type MovementDraft = {
  userId: string;
  businessId: string | null;
  productId: string;
  type: InventoryMovementInput["type"];
  quantity: string;
  reason: string;
  idempotencyKey: string;
};

const movementDraftKey = "apex.inventoryMovementDraft";

function errorTranslationKey(error: unknown):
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
  if (error.code === "network_error" || error.status === 0) return "inventory.serverUnavailable";
  if (error.status === 401) return "inventory.unauthorized";
  if (error.status === 403) return "inventory.permissionDenied";
  if (error.code === "insufficient_stock") return "inventory.stockConflict";
  if (error.code === "category_has_products") return "inventory.categoryConflict";
  if (error.code === "product_archived") return "inventory.productArchived";
  if (error.code === "duplicate_sku_or_barcode") return "inventory.skuRequired";
  return "inventory.requestFailed";
}

export default function App({ onSignOut, authUser }: { onSignOut: () => void; authUser: AuthUser | null }) {
  const { t, i18n } = useTranslation();
  const units = useUnitOptions();
  const language = languageController.getLanguage();
  const [view, setView] = useState<View>("products");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [lowStock, setLowStock] = useState(false);
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [products, setProducts] = useState<PaginatedResponse<ProductResponse> | null>(null);
  const [categoryPage, setCategoryPage] = useState<PaginatedResponse<CategoryResponse> | null>(null);
  const [movements, setMovements] = useState<InventoryMovementResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<ReturnType<typeof errorTranslationKey> | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [dialog, setDialog] = useState<"product" | "category" | "movement" | null>(null);
  const [editingProduct, setEditingProduct] = useState<ProductResponse | null>(null);
  const [editingCategory, setEditingCategory] = useState<CategoryResponse | null>(null);
  const [movementProduct, setMovementProduct] = useState<ProductResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [productErrors, setProductErrors] = useState<Record<string, string>>({});
  const [movementErrors, setMovementErrors] = useState<Record<string, string>>({});
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [productDraft, setProductDraft] = useState<ProductDraft>(emptyProduct);
  const [initialStockReason, setInitialStockReason] = useState("");
  const [categoryFromProduct, setCategoryFromProduct] = useState(false);
  const [movementType, setMovementType] = useState<InventoryMovementInput["type"]>("new-purchase");
  const [movementActualQuantity, setMovementActualQuantity] = useState("");
  const [movementQuantity, setMovementQuantity] = useState("");
  const [movementReason, setMovementReason] = useState("");
  const movementRequestKey = useRef("");
  const movementSubmissionPending = useRef(false);

  useEffect(() => {
    if (dialog !== "movement" || !movementProduct || !authUser) return;
    const draft: MovementDraft = {
      userId: authUser.id,
      businessId: authUser.businessId ?? null,
      productId: movementProduct.id,
      type: movementType,
      quantity: movementType === "adjustment" ? movementActualQuantity : movementQuantity,
      reason: movementReason,
      idempotencyKey: movementRequestKey.current,
    };
    window.sessionStorage.setItem(movementDraftKey, JSON.stringify(draft));
  }, [authUser, dialog, movementActualQuantity, movementProduct, movementQuantity, movementReason, movementType]);

  useEffect(() => {
    if (!authUser || dialog !== null || !products) return;
    const raw = window.sessionStorage.getItem(movementDraftKey);
    if (!raw) return;
    try {
      const draft = JSON.parse(raw) as MovementDraft;
      if (draft.userId !== authUser.id || draft.businessId !== (authUser.businessId ?? null)) {
        window.sessionStorage.removeItem(movementDraftKey);
        return;
      }
      const product = products.items.find((item) => item.id === draft.productId);
      if (!product) return;
      setMovementProduct(product);
      setMovementType(draft.type);
      if (draft.type === "adjustment") setMovementActualQuantity(draft.quantity);
      else setMovementQuantity(draft.quantity);
      setMovementReason(draft.reason);
      movementRequestKey.current = draft.idempotencyKey;
      setDialog("movement");
      window.sessionStorage.removeItem(movementDraftKey);
    } catch {
      window.sessionStorage.removeItem(movementDraftKey);
    }
  }, [authUser, dialog, products]);

  const loadData = useCallback(async () => {
    if (["pos", "invoices", "customers", "suppliers", "purchases", "expenses", "returns", "reports", "settings", "users"].includes(view)) {
      setLoading(false);
      setLoadError(null);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const categoriesResult = await inventoryApi.listCategories({ limit: 100, active: true });
      setCategories(categoriesResult.items);
      if (view === "categories") {
        setCategoryPage(await inventoryApi.listCategories({ search, page, limit: 20 }));
      } else {
        const query = {
          search,
          ...(categoryFilter ? { categoryId: categoryFilter } : {}),
          ...(statusFilter ? { status: statusFilter as "active" | "inactive" | "archived" } : {}),
          page,
          limit: 20,
        };
        setProducts(
          view === "stock"
            ? await inventoryApi.listInventory({ ...query, lowStock })
            : await inventoryApi.listProducts(query),
        );
        if (view === "stock") {
          setMovements((await inventoryApi.listMovements({ page: 1, limit: 10 })).items);
        }
      }
    } catch (error) {
      setLoadError(errorTranslationKey(error));
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, lowStock, page, search, statusFilter, view]);

  useEffect(() => {
    void loadData();
  }, [loadData, i18n.resolvedLanguage]);

  const categoryOptions = useMemo(
    () => categories.map((category) => ({
      value: category.id,
      label: localizedName(category.name, language),
    })),
    [categories, language],
  );
  const productCategoryOptions =
    editingProduct?.category && !categoryOptions.some((category) => category.value === editingProduct.categoryId)
      ? [
          ...categoryOptions,
          {
            value: editingProduct.categoryId ?? "",
            label: localizedName(editingProduct.category.name, language),
          },
        ]
      : categoryOptions;

  function openProduct(product: ProductResponse | null = null) {
    setEditingProduct(product);
    setSelectedCategoryId(product?.categoryId ?? "");
    setProductDraft(product ? {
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
      lowStockThreshold: String(product.lowStockThreshold),
      status: product.status === "inactive" ? "inactive" : "active",
    } : { ...emptyProduct });
    setInitialStockReason("");
    setProductErrors({});
    setDialog("product");
  }

  function openCategory(category: CategoryResponse | null = null) {
    setEditingCategory(category);
    setDialog("category");
  }

  function openMovement(product: ProductResponse) {
    setMovementProduct(product);
    setMovementActualQuantity("");
    setMovementReason("");
    setMovementQuantity("");
    setMovementType("new-purchase");
    movementRequestKey.current = createIdempotencyKey();
    setDialog("movement");
  }

  function closeDialog() {
    if (saving) return;
    setProductErrors({});
    setMovementErrors({});
    if (dialog === "category" && categoryFromProduct) {
      setCategoryFromProduct(false);
      setDialog("product");
      setEditingCategory(null);
      return;
    }
    setDialog(null);
    setEditingProduct(null);
    setEditingCategory(null);
    setMovementProduct(null);
    setProductDraft({ ...emptyProduct });
    setSelectedCategoryId("");
    setInitialStockReason("");
    setMovementActualQuantity("");
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setProductErrors({});
    const formProduct = {
      sku: productDraft.sku,
      barcode: productDraft.barcode,
      name: {
        en: productDraft.nameEn,
        ar: productDraft.nameAr,
      },
      description: {
        en: productDraft.descriptionEn,
        ar: productDraft.descriptionAr,
      },
      categoryId: selectedCategoryId,
      purchasePrice: Number(productDraft.purchasePrice),
      salePrice: Number(productDraft.salePrice),
      cost: Number(productDraft.cost),
      unit: productDraft.unit,
      lowStockThreshold: Number(productDraft.lowStockThreshold),
      status: productDraft.status,
    };
    setSaving(true);
    try {
      if (editingProduct) {
        await inventoryApi.updateProduct(editingProduct.id, formProduct);
      } else {
        await inventoryApi.createProduct({
          ...formProduct,
          initialStock: Number(productDraft.quantity),
          initialStockReason,
        });
      }
      setNotice({ message: t("inventory.productSaved"), tone: "success" });
      closeDialogAfterSave();
      await loadData();
    } catch (error) {
      if (error instanceof InventoryApiError) {
        const details = Array.isArray(error.details) ? error.details as Array<{ path?: string[]; message?: string }> : [];
        const nextErrors: Record<string, string> = {};
        for (const detail of details) {
          const field = detail.path?.at(-1);
          if (field) nextErrors[field] = detail.message ?? "Invalid value";
        }
        if (error.code === "duplicate_sku_or_barcode") nextErrors.sku = "SKU or barcode already exists.";
        if (error.code === "active_category_required") nextErrors.categoryId = "Select an active category.";
        setProductErrors(nextErrors);
        if (Object.keys(nextErrors).length === 0) setNotice({ message: t(errorTranslationKey(error)), tone: "error" });
      } else {
        setNotice({ message: t(errorTranslationKey(error)), tone: "error" });
      }
    } finally {
      setSaving(false);
    }
  }

  async function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      name: {
        en: String(form.get("nameEn") ?? ""),
        ar: String(form.get("nameAr") ?? ""),
      },
      description: {
        en: String(form.get("descriptionEn") ?? ""),
        ar: String(form.get("descriptionAr") ?? ""),
      },
      active: String(form.get("active") ?? "true") === "true",
    };
    setSaving(true);
    try {
      if (editingCategory) await inventoryApi.updateCategory(editingCategory.id, input);
      else {
        const created = await inventoryApi.createCategory(input);
        setSelectedCategoryId(created.id);
      }
      setNotice({ message: t("inventory.categorySaved"), tone: "success" });
      if (categoryFromProduct) {
        setDialog("product");
        setEditingCategory(null);
        setCategoryFromProduct(false);
      } else {
        closeDialogAfterSave();
      }
      await loadData();
    } catch (error) {
      if (error instanceof InventoryApiError) {
        if (error.code === "insufficient_stock") {
          setMovementErrors({ quantity: "Quantity exceeds the available stock." });
        } else if (error.code === "inventory_changed") {
          setMovementErrors({ quantity: "Stock changed. Reload and verify the quantity." });
        } else {
          setNotice({ message: t(errorTranslationKey(error)), tone: "error" });
        }
      } else {
        setNotice({ message: t(errorTranslationKey(error)), tone: "error" });
      }
    } finally {
      setSaving(false);
    }
  }

  async function submitMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (movementSubmissionPending.current) return;
    setMovementErrors({});
    if (!movementProduct) return;
    const form = new FormData(event.currentTarget);
    const type = movementType;
    const input: InventoryMovementInput =
      type === "adjustment"
        ? {
            type,
            quantity: movementActualQuantity.trim() === "" ? Number.NaN : Number(movementActualQuantity),
            reason: movementReason,
          }
        : {
            type,
            quantity: movementQuantity.trim() === "" ? Number.NaN : Number(movementQuantity),
            reason: movementReason,
          };
    setSaving(true);
    movementSubmissionPending.current = true;
    try {
      await inventoryApi.createMovement(movementProduct.id, {
        ...input,
        idempotencyKey: movementRequestKey.current,
      });
      setNotice({ message: t("inventory.movementSaved"), tone: "success" });
      closeDialogAfterSave();
      await loadData();
    } catch (error) {
      setNotice({ message: t(errorTranslationKey(error)), tone: "error" });
    } finally {
      movementSubmissionPending.current = false;
      setSaving(false);
    }
  }

  function closeDialogAfterSave() {
    setDialog(null);
    setEditingProduct(null);
    setEditingCategory(null);
    setMovementProduct(null);
    setMovementActualQuantity("");
    setMovementQuantity("");
    setMovementReason("");
    setProductDraft({ ...emptyProduct });
    setSelectedCategoryId("");
    setInitialStockReason("");
    movementRequestKey.current = "";
  }

  async function removeProduct(product: ProductResponse) {
    if (!window.confirm(t("inventory.confirmDelete"))) return;
    try {
      await inventoryApi.deleteProduct(product.id);
      setNotice({ message: t("inventory.productDeleted"), tone: "success" });
      await loadData();
    } catch (error) {
      setNotice({ message: t(errorTranslationKey(error)), tone: "error" });
    }
  }

  async function removeCategory(category: CategoryResponse) {
    if (!window.confirm(t("inventory.confirmDelete"))) return;
    try {
      await inventoryApi.deleteCategory(category.id);
      setNotice({ message: t("inventory.categoryDeactivated"), tone: "success" });
      await loadData();
    } catch (error) {
      setNotice({ message: t(errorTranslationKey(error)), tone: "error" });
    }
  }

  async function restoreProduct(product: ProductResponse) {
    try {
      await inventoryApi.restoreProduct(product.id);
      setNotice({ message: t("inventory.productRestored"), tone: "success" });
      await loadData();
    } catch (error) {
      setNotice({ message: t(errorTranslationKey(error)), tone: "error" });
    }
  }

  const productColumns = [
    {
      key: "product",
      header: t("inventory.product"),
      cell: (product: ProductResponse) => (
        <div className="inventory-product-name">
          <strong>{localizedName(product.name, language)}</strong>
          <span>{product.sku}{product.barcode ? ` · ${product.barcode}` : ""}</span>
        </div>
      ),
    },
    {
      key: "category",
      header: t("inventory.category"),
      cell: (product: ProductResponse) => product.category ? localizedName(product.category.name, language) : "—",
    },
    {
      key: "salePrice",
      header: t("inventory.salePrice"),
      cell: (product: ProductResponse) => formatCurrency(product.salePrice, "EGP", language),
    },
    {
      key: "quantity",
      header: t("inventory.quantity"),
      cell: (product: ProductResponse) => (
        <Badge tone={product.quantity <= product.lowStockThreshold ? "warning" : "positive"}>
          {formatNumber(product.quantity, language)} {product.unit}
        </Badge>
      ),
    },
    {
      key: "status",
      header: t("inventory.status"),
      cell: (product: ProductResponse) => (
        <Badge tone={product.status === "active" ? "brand" : "neutral"}>
          {t(product.status === "active" ? "inventory.active" : product.status === "inactive" ? "inventory.inactive" : "inventory.archived")}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: t("inventory.actions"),
      cell: (product: ProductResponse) => product.status === "archived"
        ? <Button size="sm" variant="secondary" onClick={() => void restoreProduct(product)}>{t("inventory.restore")}</Button>
        : (
          <div className="inventory-row-actions">
            <Button size="sm" variant="quiet" onClick={() => openProduct(product)}>{t("inventory.edit")}</Button>
            <Button size="sm" variant="secondary" onClick={() => openMovement(product)}>{t("inventory.recordMovement")}</Button>
            <Button size="sm" variant="danger" onClick={() => void removeProduct(product)}>{t("inventory.delete")}</Button>
          </div>
        ),
    },
  ];

  const categoryColumns = [
    {
      key: "category",
      header: t("inventory.category"),
      cell: (category: CategoryResponse) => (
        <div className="inventory-product-name">
          <strong>{localizedName(category.name, language)}</strong>
          <span>{category.name.en} · {category.name.ar}</span>
        </div>
      ),
    },
    { key: "description", header: t("inventory.descriptionEnglish"), cell: (category: CategoryResponse) => category.description[language] || "—" },
    {
      key: "status",
      header: t("inventory.status"),
      cell: (category: CategoryResponse) => (
        <Badge tone={category.active ? "positive" : "neutral"}>
          {t(category.active ? "inventory.active" : "inventory.inactive")}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: t("inventory.actions"),
      cell: (category: CategoryResponse) => (
        <div className="inventory-row-actions">
          <Button size="sm" variant="quiet" onClick={() => openCategory(category)}>{t("inventory.edit")}</Button>
          <Button size="sm" variant="danger" onClick={() => void removeCategory(category)}>{t("inventory.delete")}</Button>
        </div>
      ),
    },
  ];

  return (
    <main className="inventory-app" dir={getTextDirection(language)}>
      <header className="inventory-topbar">
        <a className="wordmark" href="/" aria-label={t("app.name")} dir="ltr">
          <span className="brand-symbol" aria-hidden="true">
            <span className="brand-bar brand-bar--one" />
            <span className="brand-bar brand-bar--two" />
            <span className="brand-bar brand-bar--three" />
            <span className="brand-spark" />
          </span>
          <span className="brand-name"><strong>APEX</strong><span className="brand-product">POS</span></span>
        </a>
        <div className="inventory-session-actions">
          <a className="inventory-pricing-link" href="/pricing">Pricing Plans</a>
          <Button size="sm" variant="quiet" onClick={onSignOut}>{t("auth.signOut")}</Button>
          <LanguageSwitcher />
        </div>
      </header>

      <section className="inventory-heading">
        <div>
          <p className="hero-kicker"><span className="kicker-spark" aria-hidden="true" />{t(
            view === "pos" || view === "invoices" ? "areas.sales" :
            view === "customers" ? "areas.customers" :
            view === "suppliers" ? "areas.suppliers" :
            view === "users" ? "users.title" :
            view === "purchases" ? "areas.purchases" :
            ["expenses", "returns", "reports", "settings"].includes(view) ? "areas.business" : "areas.inventory",
          )}</p>
          <h1>{t(
            view === "pos" ? "sales.title" :
            view === "invoices" ? "sales.invoiceHistory" :
            view === "customers" ? "customers.title" :
            view === "suppliers" ? "suppliers.title" :
            view === "purchases" ? "purchases.title" :
            view === "expenses" ? "expenses.title" :
            view === "returns" ? "returns.title" :
            view === "reports" ? "reports.title" :
            view === "users" ? "users.title" :
            view === "settings" ? "settings.title" : "inventory.title",
          )}</h1>
          <p>{t(
            view === "pos" ? "sales.scanHint" :
            view === "invoices" ? "sales.invoiceHistory" :
            view === "customers" ? "customers.subtitle" :
            view === "suppliers" ? "suppliers.subtitle" :
            view === "purchases" ? "purchases.subtitle" :
            view === "users" ? "users.subtitle" : "inventory.subtitle",
          )}</p>
        </div>
        {view === "categories" ? (
          <Button onClick={() => openCategory()}>{t("inventory.addCategory")}</Button>
        ) : (view === "products" || view === "stock") ? (
          <Button onClick={() => openProduct()}>{t("inventory.addProduct")}</Button>
        ) : null}
      </section>

      <nav className="inventory-tabs" aria-label={t("app.name")}>
        {(["products", "categories", "stock", "pos", "invoices", "customers", "suppliers", "purchases", "expenses", "returns", "reports", "users", "settings"] as const).map((item) => (
          <button
            type="button"
            key={item}
            className={view === item ? "inventory-tab is-active" : "inventory-tab"}
            aria-current={view === item ? "page" : undefined}
            onClick={() => { setView(item); setPage(1); }}
          >
            {t(
              item === "products" ? "inventory.products" :
              item === "categories" ? "inventory.categories" :
              item === "stock" ? "inventory.stock" :
              item === "pos" ? "sales.checkout" :
              item === "invoices" ? "sales.invoices" :
              item === "customers" ? "customers.title" :
              item === "suppliers" ? "suppliers.title" :
              item === "purchases" ? "purchases.title" :
              item === "expenses" ? "expenses.title" :
              item === "returns" ? "returns.title" :
              item === "reports" ? "reports.title" :
              item === "users" ? "users.title" : "settings.title",
            )}
          </button>
        ))}
      </nav>

      {view === "users" && <UsersPanel />}

      {(view === "products" || view === "categories" || view === "stock") && (
      <section className="inventory-toolbar" aria-label={t("inventory.title")}>
        <Input
          label={t("inventory.search")}
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }}
          type="search"
        />
        {view !== "categories" && (
          <>
            <Select
              label={t("inventory.category")}
              value={categoryFilter}
              onChange={(event) => { setCategoryFilter(event.target.value); setPage(1); }}
              options={categoryOptions}
              placeholder={t("inventory.allCategories")}
            />
            <Select
              label={t("inventory.status")}
              value={statusFilter}
              onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}
              options={[
                { value: "active", label: t("inventory.active") },
                { value: "inactive", label: t("inventory.inactive") },
                { value: "archived", label: t("inventory.archived") },
              ]}
              placeholder={t("inventory.allStatuses")}
            />
            {view === "stock" && (
              <label className="inventory-checkbox">
                <input type="checkbox" checked={lowStock} onChange={(event) => { setLowStock(event.target.checked); setPage(1); }} />
                <span>{t("inventory.lowStockOnly")}</span>
              </label>
            )}
          </>
        )}
      </section>
      )}

      {notice && <Toast message={notice.message} tone={notice.tone} onDismiss={() => setNotice(null)} />}
      {loadError && (
        <div className="inventory-error" role="alert">
          <span>{t(loadError)}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadData()}>{t("inventory.retry")}</Button>
        </div>
      )}
      {loading ? (
        <div className="inventory-loading" role="status">{t("states.loading")}…</div>
      ) : view === "pos" || view === "invoices" ? (
        <SalesPanel view={view === "pos" ? "checkout" : "invoices"} />
      ) : view === "purchases" ? (
        <PurchasesPanel />
      ) : view === "customers" || view === "suppliers" ? (
        <PartiesPanel key={view} kind={view} />
      ) : ["expenses", "returns", "reports", "settings"].includes(view) ? (
        <BusinessPanel view={view as "expenses" | "returns" | "reports" | "settings"} />
      ) : loadError && (view === "categories" ? !categoryPage : !products) ? null : view === "categories" ? (
        <>
          <Table
            caption={t("inventory.categories")}
            columns={categoryColumns}
            rows={categoryPage?.items ?? []}
            getRowKey={(category) => category.id}
            emptyTitle={t("inventory.noCategories")}
            emptyDescription={t("states.emptyDescription")}
          />
          {categoryPage && categoryPage.pages > 1 && (
            <Pagination page={categoryPage.page} pages={categoryPage.pages} onPage={setPage} />
          )}
        </>
      ) : (
        <>
          <Table
            caption={view === "stock" ? t("inventory.stock") : t("inventory.products")}
            columns={productColumns}
            rows={products?.items ?? []}
            getRowKey={(product) => product.id}
            emptyTitle={t("inventory.noProducts")}
            emptyDescription={t("states.emptyDescription")}
          />
          {products && products.pages > 1 && (
            <Pagination page={products.page} pages={products.pages} onPage={setPage} />
          )}
          {view === "stock" && (
            <section className="inventory-movements">
              <h2>{t("inventory.recordMovement")}</h2>
              <div className="inventory-movement-list">
                {movements.length === 0 ? <p>{t("inventory.noMovements")}</p> : movements.map((movement) => {
                  const product = products?.items.find((item) => item.id === movement.productId);
                  return (
                    <article key={movement.id}>
                      <strong>{product ? localizedName(product.name, language) : movement.productId.slice(-6)}</strong>
                      <span>{t(movement.type === "stock-in" ? "inventory.stockIn" : movement.type === "stock-out" ? "inventory.stockOut" : movement.type === "sale" ? "inventory.saleMovement" : "inventory.adjustment")}</span>
                      <span>{formatNumber(movement.quantity, language)}</span>
                      <span>{movement.type === "sale" ? movement.invoiceNumber ?? movement.reason : movement.reason}</span>
                      <time dateTime={movement.createdAt}>{formatDate(movement.createdAt, language)}</time>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      <Dialog
        open={dialog === "product"}
        title={editingProduct ? t("inventory.editProduct") : t("inventory.addProduct")}
        onClose={closeDialog}
        className="inventory-dialog"
      >
        <form className="inventory-form" onSubmit={(event) => void submitProduct(event)} key={editingProduct?.id ?? "new-product"}>
          <div className="inventory-form-grid">
            <Input name="sku" label={t("inventory.sku")} required dir="ltr" value={productDraft.sku} onChange={(event) => setProductDraft((draft) => ({ ...draft, sku: event.target.value }))} error={productErrors.sku} />
            <Input name="barcode" label={t("inventory.barcode")} dir="ltr" value={productDraft.barcode} onChange={(event) => setProductDraft((draft) => ({ ...draft, barcode: event.target.value }))} error={productErrors.barcode} />
            <Input name="nameEn" label={t("inventory.nameEnglish")} required dir="ltr" value={productDraft.nameEn} onChange={(event) => setProductDraft((draft) => ({ ...draft, nameEn: event.target.value }))} error={productErrors.en ?? productErrors.name} />
            <Input name="nameAr" label={t("inventory.nameArabic")} required dir="rtl" value={productDraft.nameAr} onChange={(event) => setProductDraft((draft) => ({ ...draft, nameAr: event.target.value }))} error={productErrors.ar} />
            <Input name="descriptionEn" label={t("inventory.descriptionEnglish")} dir="ltr" value={productDraft.descriptionEn} onChange={(event) => setProductDraft((draft) => ({ ...draft, descriptionEn: event.target.value }))} />
            <Input name="descriptionAr" label={t("inventory.descriptionArabic")} dir="rtl" value={productDraft.descriptionAr} onChange={(event) => setProductDraft((draft) => ({ ...draft, descriptionAr: event.target.value }))} />
            <div>
              <Select name="categoryId" label={t("inventory.category")} options={productCategoryOptions} value={selectedCategoryId} onChange={(event) => setSelectedCategoryId(event.target.value)} placeholder={t("fields.chooseOption")} error={productErrors.categoryId} />
              <Button type="button" variant="secondary" size="sm" onClick={() => { setCategoryFromProduct(true); openCategory(); }}>
                {t("inventory.addCategory")}
              </Button>
            </div>
            <Select name="unit" label={t("inventory.unit")} options={units} value={productDraft.unit} onChange={(event) => setProductDraft((draft) => ({ ...draft, unit: event.target.value }))} />
            <Input name="purchasePrice" label={t("inventory.purchasePrice")} hint={language === "ar" ? "سعر آخر فاتورة شراء للمنتج" : "Latest supplier purchase price"} dir="ltr" type="number" inputMode="decimal" min="0" step="0.01" required value={productDraft.purchasePrice} onChange={(event) => setProductDraft((draft) => ({ ...draft, purchasePrice: event.target.value }))} error={productErrors.purchasePrice} />
            <Input name="salePrice" label={t("inventory.salePrice")} hint={language === "ar" ? "السعر الذي يدفعه العميل" : "Price charged to customers"} dir="ltr" type="number" inputMode="decimal" min="0" step="0.01" required value={productDraft.salePrice} onChange={(event) => setProductDraft((draft) => ({ ...draft, salePrice: event.target.value }))} error={productErrors.salePrice} />
            <Input name="cost" label={t("inventory.cost")} hint={language === "ar" ? "التكلفة الداخلية المحسوبة بمتوسط المخزون" : "Calculated weighted inventory cost"} dir="ltr" type="number" inputMode="decimal" min="0" step="0.01" required value={productDraft.cost} onChange={(event) => setProductDraft((draft) => ({ ...draft, cost: event.target.value }))} error={productErrors.cost} />
            {!editingProduct && (
              <>
                <Input name="quantity" label={t("inventory.initialStock")} dir="ltr" type="number" inputMode="numeric" min="0" step="1" required value={productDraft.quantity} onChange={(event) => setProductDraft((draft) => ({ ...draft, quantity: event.target.value }))} error={productErrors.initialStock} />
                <Input name="initialStockReason" label={t("inventory.initialStockReason")} value={initialStockReason} onChange={(event) => setInitialStockReason(event.target.value)} required={Number(productDraft.quantity) > 0} />
              </>
            )}
            <Input name="lowStockThreshold" label={t("inventory.lowStockThreshold")} dir="ltr" type="number" inputMode="numeric" min="0" step="1" required value={productDraft.lowStockThreshold} onChange={(event) => setProductDraft((draft) => ({ ...draft, lowStockThreshold: event.target.value }))} />
            <Select name="status" label={t("inventory.status")} options={[
              { value: "active", label: t("inventory.active") },
              { value: "inactive", label: t("inventory.inactive") },
            ]} value={productDraft.status} onChange={(event) => setProductDraft((draft) => ({ ...draft, status: event.target.value as "active" | "inactive" }))} />
          </div>
          <div className="inventory-form-actions">
            <Button type="button" variant="secondary" onClick={closeDialog}>{t("actions.cancel")}</Button>
            <Button type="submit" loading={saving}>{t("inventory.saveProduct")}</Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={dialog === "category"}
        title={editingCategory ? t("inventory.editCategory") : t("inventory.addCategory")}
        onClose={closeDialog}
        className="inventory-dialog"
      >
        <form className="inventory-form" onSubmit={(event) => void submitCategory(event)} key={editingCategory?.id ?? "new-category"}>
          <div className="inventory-form-grid">
            <Input name="nameEn" label={t("inventory.nameEnglish")} required dir="ltr" defaultValue={editingCategory?.name.en ?? ""} />
            <Input name="nameAr" label={t("inventory.nameArabic")} required dir="rtl" defaultValue={editingCategory?.name.ar ?? ""} />
            <Input name="descriptionEn" label={t("inventory.descriptionEnglish")} dir="ltr" defaultValue={editingCategory?.description.en ?? ""} />
            <Input name="descriptionAr" label={t("inventory.descriptionArabic")} dir="rtl" defaultValue={editingCategory?.description.ar ?? ""} />
            {editingCategory && <Select name="active" label={t("inventory.status")} defaultValue={String(editingCategory.active)} options={[
              { value: "true", label: t("inventory.active") },
              { value: "false", label: t("inventory.inactive") },
            ]} />}
          </div>
          <div className="inventory-form-actions">
            <Button type="button" variant="secondary" onClick={closeDialog}>{t("actions.cancel")}</Button>
            <Button type="submit" loading={saving}>{t("inventory.saveCategory")}</Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={dialog === "movement"}
        title={`${t("inventory.recordMovement")}${movementProduct ? ` · ${localizedName(movementProduct.name, language)}` : ""}`}
        onClose={closeDialog}
        className="inventory-dialog inventory-dialog--compact"
      >
        <form className="inventory-form" onSubmit={(event) => void submitMovement(event)} key={movementProduct?.id ?? "new-movement"}>
          <div className="inventory-form-grid">
            <Select name="type" label={t("inventory.movementType")} value={movementType} onChange={(event) => setMovementType(event.target.value as InventoryMovementInput["type"])} options={[
              { value: "new-purchase", label: "New Purchase" },
              { value: "customer-return", label: "Customer Return" },
              { value: "opening-balance", label: "Opening Balance" },
              { value: "stock-correction-increase", label: "Stock Correction Increase" },
              { value: "stock-correction-decrease", label: "Stock Correction Decrease" },
              { value: "return-to-supplier", label: "Return to Supplier" },
              { value: "damaged-lost", label: "Damaged/Lost" },
              { value: "adjustment", label: "Physical Stock Count" },
            ]} />
            <Input
              name="quantity"
              label={movementType === "adjustment" ? "Actual counted quantity" : t("inventory.movementQuantity")}
              type="number"
              min="0"
              step="1"
              value={movementType === "adjustment" ? movementActualQuantity : movementQuantity}
              onChange={(event) => movementType === "adjustment"
                ? setMovementActualQuantity(event.target.value)
                : setMovementQuantity(event.target.value)}
              required
              error={movementErrors.quantity}
            />
            <Input name="reason" label={t("inventory.reason")} minLength={2} maxLength={500} required value={movementReason} onChange={(event) => setMovementReason(event.target.value)} error={movementErrors.reason} />
          </div>
          {movementType === "adjustment" && movementProduct && movementActualQuantity.trim() !== "" && Number.isFinite(Number(movementActualQuantity)) && (
            <p>
              Calculated difference: {formatNumber(Number(movementActualQuantity) - movementProduct.quantity, language)}
            </p>
          )}
          <div className="inventory-form-actions">
            <Button type="button" variant="secondary" onClick={closeDialog}>{t("actions.cancel")}</Button>
            <Button type="submit" loading={saving}>{t("inventory.saveMovement")}</Button>
          </div>
        </form>
      </Dialog>
    </main>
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

function Pagination({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="inventory-pagination">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t("inventory.previousPage")}</Button>
      <span>{t("inventory.pageOf", { page, pages })}</span>
      <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>{t("inventory.nextPage")}</Button>
    </div>
  );
}
