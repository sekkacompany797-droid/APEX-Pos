import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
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
  type PaginatedResponse,
  type ProductResponse,
} from "@apex-pos/shared";
import { Badge, Button, Dialog, Input, Select, Table, Toast } from "./components";
import { LanguageSwitcher } from "./components/LanguageSwitcher";
import { SalesPanel } from "./SalesPanel";
import { PartiesPanel } from "./PartiesPanel";
import { PurchasesPanel } from "./PurchasesPanel";
import { BusinessPanel } from "./BusinessPanel";
import { inventoryApi } from "./inventory-api";
import { languageController } from "./i18n";
import "./inventory.css";

type View = "products" | "categories" | "stock" | "pos" | "invoices" | "customers" | "suppliers" | "purchases" | "expenses" | "returns" | "reports" | "settings";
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
  if (error.status === 401) return "inventory.unauthorized";
  if (error.status === 403) return "inventory.permissionDenied";
  if (error.code === "insufficient_stock") return "inventory.stockConflict";
  if (error.code === "category_has_products") return "inventory.categoryConflict";
  if (error.code === "product_archived") return "inventory.productArchived";
  if (error.code === "duplicate_sku_or_barcode") return "inventory.skuRequired";
  return "inventory.requestFailed";
}

export default function App({ onSignOut }: { onSignOut: () => void }) {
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

  const loadData = useCallback(async () => {
    if (["pos", "invoices", "customers", "suppliers", "purchases", "expenses", "returns", "reports", "settings"].includes(view)) {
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
    setDialog("product");
  }

  function openCategory(category: CategoryResponse | null = null) {
    setEditingCategory(category);
    setDialog("category");
  }

  function openMovement(product: ProductResponse) {
    setMovementProduct(product);
    setDialog("movement");
  }

  function closeDialog() {
    if (saving) return;
    setDialog(null);
    setEditingProduct(null);
    setEditingCategory(null);
    setMovementProduct(null);
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const formProduct = {
      sku: String(form.get("sku") ?? ""),
      barcode: String(form.get("barcode") ?? ""),
      name: {
        en: String(form.get("nameEn") ?? ""),
        ar: String(form.get("nameAr") ?? ""),
      },
      description: {
        en: String(form.get("descriptionEn") ?? ""),
        ar: String(form.get("descriptionAr") ?? ""),
      },
      categoryId: String(form.get("categoryId") ?? ""),
      purchasePrice: Number(form.get("purchasePrice")),
      salePrice: Number(form.get("salePrice")),
      cost: Number(form.get("cost")),
      unit: String(form.get("unit") ?? ""),
      lowStockThreshold: Number(form.get("lowStockThreshold")),
      status: String(form.get("status") ?? "active") as "active" | "inactive",
    };
    setSaving(true);
    try {
      if (editingProduct) {
        await inventoryApi.updateProduct(editingProduct.id, formProduct);
      } else {
        await inventoryApi.createProduct({
          ...formProduct,
          initialStock: Number(form.get("quantity")),
          initialStockReason: String(form.get("initialStockReason") ?? ""),
        });
      }
      setNotice({ message: t("inventory.productSaved"), tone: "success" });
      closeDialogAfterSave();
      await loadData();
    } catch (error) {
      setNotice({ message: t(errorTranslationKey(error)), tone: "error" });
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
      else await inventoryApi.createCategory(input);
      setNotice({ message: t("inventory.categorySaved"), tone: "success" });
      closeDialogAfterSave();
      await loadData();
    } catch (error) {
      setNotice({ message: t(errorTranslationKey(error)), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function submitMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!movementProduct) return;
    const form = new FormData(event.currentTarget);
    const type = String(form.get("type")) as InventoryMovementInput["type"];
    const input: InventoryMovementInput =
      type === "adjustment"
        ? {
            type,
            quantity: Number(form.get("quantity")),
            reason: String(form.get("reason") ?? ""),
          }
        : {
            type,
            quantity: Number(form.get("quantity")),
            reason: String(form.get("reason") ?? ""),
          };
    setSaving(true);
    try {
      await inventoryApi.createMovement(movementProduct.id, input);
      setNotice({ message: t("inventory.movementSaved"), tone: "success" });
      closeDialogAfterSave();
      await loadData();
    } catch (error) {
      setNotice({ message: t(errorTranslationKey(error)), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  function closeDialogAfterSave() {
    setDialog(null);
    setEditingProduct(null);
    setEditingCategory(null);
    setMovementProduct(null);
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
            view === "settings" ? "settings.title" : "inventory.title",
          )}</h1>
          <p>{t(
            view === "pos" ? "sales.scanHint" :
            view === "invoices" ? "sales.invoiceHistory" :
            view === "customers" ? "customers.subtitle" :
            view === "suppliers" ? "suppliers.subtitle" :
            view === "purchases" ? "purchases.subtitle" : "inventory.subtitle",
          )}</p>
        </div>
        {view === "categories" ? (
          <Button onClick={() => openCategory()}>{t("inventory.addCategory")}</Button>
        ) : (view === "products" || view === "stock") ? (
          <Button onClick={() => openProduct()}>{t("inventory.addProduct")}</Button>
        ) : null}
      </section>

      <nav className="inventory-tabs" aria-label={t("app.name")}>
        {(["products", "categories", "stock", "pos", "invoices", "customers", "suppliers", "purchases", "expenses", "returns", "reports", "settings"] as const).map((item) => (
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
              item === "reports" ? "reports.title" : "settings.title",
            )}
          </button>
        ))}
      </nav>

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
            <Input name="sku" label={t("inventory.sku")} required dir="ltr" defaultValue={editingProduct?.sku ?? ""} />
            <Input name="barcode" label={t("inventory.barcode")} dir="ltr" defaultValue={editingProduct?.barcode ?? ""} />
            <Input name="nameEn" label={t("inventory.nameEnglish")} required dir="ltr" defaultValue={editingProduct?.name.en ?? ""} />
            <Input name="nameAr" label={t("inventory.nameArabic")} required dir="rtl" defaultValue={editingProduct?.name.ar ?? ""} />
            <Input name="descriptionEn" label={t("inventory.descriptionEnglish")} dir="ltr" defaultValue={editingProduct?.description.en ?? ""} />
            <Input name="descriptionAr" label={t("inventory.descriptionArabic")} dir="rtl" defaultValue={editingProduct?.description.ar ?? ""} />
            <Select name="categoryId" label={t("inventory.category")} options={productCategoryOptions} defaultValue={editingProduct?.categoryId ?? ""} placeholder={t("fields.chooseOption")} />
            <Select name="unit" label={t("inventory.unit")} options={units} defaultValue={editingProduct?.unit ?? "piece"} />
            <Input name="purchasePrice" label={t("inventory.purchasePrice")} dir="ltr" type="number" min="0" step="0.01" required defaultValue={editingProduct?.purchasePrice ?? ""} />
            <Input name="salePrice" label={t("inventory.salePrice")} dir="ltr" type="number" min="0" step="0.01" required defaultValue={editingProduct?.salePrice ?? ""} />
            <Input name="cost" label={t("inventory.cost")} dir="ltr" type="number" min="0" step="0.01" required defaultValue={editingProduct?.cost ?? ""} />
            {!editingProduct && (
              <>
                <Input name="quantity" label={t("inventory.initialStock")} dir="ltr" type="number" min="0" step="0.001" required defaultValue="0" />
                <Input name="initialStockReason" label={t("inventory.initialStockReason")} />
              </>
            )}
            <Input name="lowStockThreshold" label={t("inventory.lowStockThreshold")} dir="ltr" type="number" min="0" step="0.001" required defaultValue={editingProduct?.lowStockThreshold ?? "0"} />
            <Select name="status" label={t("inventory.status")} options={[
              { value: "active", label: t("inventory.active") },
              { value: "inactive", label: t("inventory.inactive") },
            ]} defaultValue={editingProduct?.status ?? "active"} />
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
            <Select name="type" label={t("inventory.movementType")} options={[
              { value: "stock-in", label: t("inventory.stockIn") },
              { value: "stock-out", label: t("inventory.stockOut") },
              { value: "adjustment", label: t("inventory.adjustment") },
            ]} defaultValue="stock-in" />
            <Input name="quantity" label={t("inventory.movementQuantity")} type="number" min="0" step="0.001" required />
            <Input name="reason" label={t("inventory.reason")} minLength={2} maxLength={500} required />
          </div>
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
