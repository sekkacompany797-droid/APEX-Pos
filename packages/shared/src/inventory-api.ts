import {
  categoryInputSchema,
  categoryListQuerySchema,
  categoryResponseSchema,
  categoryUpdateSchema,
  inventoryListQuerySchema,
  inventoryMovementInputSchema,
  inventoryMovementResponseSchema,
  movementListQuerySchema,
  paginatedResponseSchema,
  productInputSchema,
  productListQuerySchema,
  productResponseSchema,
  productUpdateSchema,
  type CategoryInput,
  type CategoryResponse,
  type CategoryUpdate,
  type InventoryMovementInput,
  type InventoryMovementResponse,
  type PaginatedResponse,
  type ProductInput,
  type ProductResponse,
  type ProductUpdate,
} from "./inventory.js";
import {
  authSessionSchema,
  businessRegistrationSchema,
  changePasswordSchema,
  authUserSchema,
  loginInputSchema,
  paginatedUsersSchema,
  userInputSchema,
  userListQuerySchema,
  userUpdateSchema,
  type AuthSession,
  type AuthUser,
  type LoginInput,
  type BusinessRegistrationInput,
  type ChangePasswordInput,
  type UserInput,
  type UserUpdate,
} from "./auth.js";
import {
  checkoutInputSchema,
  invoiceResponseSchema,
  saleProductSearchQuerySchema,
  salesConfigResponseSchema,
  salesListQuerySchema,
  salesPageResponseSchema,
  type CheckoutInput,
  type InvoiceResponse,
  type SalesListQuery,
} from "./sales.js";
import {
  purchaseConfigSchema,
  purchaseInputSchema,
  purchaseListQuerySchema,
  purchasePageResponseSchema,
  purchaseProductQuerySchema,
  purchaseResponseSchema,
  purchaseSupplierQuerySchema,
  supplierPaymentInputSchema,
  type PurchaseInput,
  type PurchaseListQuery,
  type PurchaseProductQuery,
  type PurchaseResponse,
  type PurchaseSupplierQuery,
  type SupplierPaymentInput,
} from "./purchases.js";
import {
  customerDetailResponseSchema,
  customerInputSchema,
  customerPageResponseSchema,
  customerResponseSchema,
  customerUpdateSchema,
  partyHistoryQuerySchema,
  partyListQuerySchema,
  supplierDetailResponseSchema,
  supplierInputSchema,
  supplierPageResponseSchema,
  supplierResponseSchema,
  supplierUpdateSchema,
  type CustomerDetailResponse,
  type CustomerInput,
  type CustomerResponse,
  type CustomerUpdate,
  type PartyHistoryQuery,
  type PartyListQuery,
  type SupplierDetailResponse,
  type SupplierInput,
  type SupplierResponse,
  type SupplierUpdate,
} from "./parties.js";
import { z } from "zod";
import {
  businessSettingsSchema,
  expenseInputSchema,
  expenseQuerySchema,
  expenseUpdateSchema,
  purchaseReturnInputSchema,
  salesReturnInputSchema,
  type BusinessSettings,
  type ExpenseInput,
  type ExpenseUpdate,
  type PurchaseReturnInput,
  type SalesReturnInput,
  customerPaymentInputSchema,
  reportQuerySchema,
  type CustomerPaymentInput,
} from "./business.js";

export class InventoryApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(code);
    this.name = "InventoryApiError";
  }
}

export interface InventoryApiOptions {
  baseUrl: string;
  getAccessToken?: () => string | null | Promise<string | null>;
  onUnauthorized?: () => void;
  fetcher?: typeof fetch;
}

export interface ListQuery {
  search?: string;
  categoryId?: string;
  status?: "active" | "inactive" | "archived";
  lowStock?: boolean;
  page?: number;
  limit?: number;
}

export interface MovementQuery {
  productId?: string;
  page?: number;
  limit?: number;
}

function queryString(params: Record<string, string | number | boolean | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : "";
}

const noContentSchema = {
  parse(value: unknown) {
    if (value !== undefined) throw new Error("Expected an empty API response");
  },
};

export function createInventoryApi({
  baseUrl,
  fetcher = globalThis.fetch,
  getAccessToken,
  onUnauthorized,
}: InventoryApiOptions) {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");
  const root = /\/api\/v1$/i.test(normalizedBaseUrl)
    ? normalizedBaseUrl
    : `${normalizedBaseUrl}/api/v1`;

  async function request<T>(
    path: string,
    schema: { parse(value: unknown): T },
    init: RequestInit = {},
  ): Promise<T> {
    const token = await getAccessToken?.();
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    if (init.body) headers.set("Content-Type", "application/json");
    if (token) headers.set("Authorization", `Bearer ${token}`);

    let response: Response;
    try {
      response = await fetcher(`${root}${path}`, { ...init, headers });
    } catch {
      throw new InventoryApiError(0, "network_error");
    }

    if (response.status === 204) return schema.parse(undefined);
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new InventoryApiError(response.status, "invalid_api_response");
    }

    if (!response.ok) {
      if (response.status === 401 && token) onUnauthorized?.();
      const error =
        typeof body === "object" && body !== null && "error" in body
          ? body.error
          : undefined;
      const record = typeof error === "object" && error !== null ? error : {};
      throw new InventoryApiError(
        response.status,
        "code" in record && typeof record.code === "string" ? record.code : "request_failed",
        "details" in record ? record.details : undefined,
      );
    }

    return schema.parse(body);
  }

  const pageOf = <T extends z.ZodType>(schema: T) =>
    paginatedResponseSchema(schema);

  return {
    registerBusiness(input: BusinessRegistrationInput): Promise<{ businessId: string; accessToken: string; refreshToken: string; tokenType: "Bearer"; expiresIn: number; user: AuthUser }> {
      const body = businessRegistrationSchema.parse(input);
      return request("/auth/register-business", z.object({
        businessId: z.string(),
        accessToken: z.string().min(1),
        refreshToken: z.string().min(1),
        tokenType: z.literal("Bearer"),
        expiresIn: z.number().int().positive(),
        user: authUserSchema,
      }), { method: "POST", body: JSON.stringify(body) });
    },
    login(input: LoginInput): Promise<AuthSession> {
      const body = loginInputSchema.parse(input);
      return request("/auth/login", authSessionSchema, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    changePassword(input: ChangePasswordInput): Promise<void> {
      const body = changePasswordSchema.parse(input);
      return request("/auth/change-password", noContentSchema, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    refreshSession(refreshToken: string): Promise<{ accessToken: string; refreshToken: string; tokenType: "Bearer"; expiresIn: number }> {
      return request("/auth/refresh", z.object({
        accessToken: z.string().min(1),
        refreshToken: z.string().min(1),
        tokenType: z.literal("Bearer"),
        expiresIn: z.number().int().positive(),
      }), {
        method: "POST",
        body: JSON.stringify({ refreshToken }),
      });
    },
    logout(): Promise<void> {
      return request("/auth/logout", noContentSchema, { method: "POST" });
    },
    currentUser(): Promise<AuthUser> {
      return request("/auth/me", authUserSchema);
    },
    listUsers(query: { search?: string; role?: string; status?: "active" | "inactive"; page?: number; limit?: number } = {}) {
      const parsed = userListQuerySchema.parse(query);
      return request("/users" + queryString(parsed), paginatedUsersSchema);
    },
    createUser(input: UserInput): Promise<AuthUser> {
      const body = userInputSchema.parse(input);
      return request("/users", authUserSchema, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    getUser(id: string): Promise<AuthUser> {
      return request(`/users/${id}`, authUserSchema);
    },
    listRoles(): Promise<{ roles: string[] }> {
      return request("/roles", z.object({ roles: z.array(z.string()) }));
    },
    listPermissions(): Promise<{ permissions: string[] }> {
      return request("/permissions", z.object({ permissions: z.array(z.string()) }));
    },
    updateUser(id: string, input: UserUpdate): Promise<AuthUser> {
      const body = userUpdateSchema.parse(input);
      return request(`/users/${id}`, authUserSchema, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
    },
    deactivateUser(id: string) {
      return request<AuthUser>(`/users/${id}/status`, authUserSchema, {
        method: "PATCH",
        body: JSON.stringify({ active: false }),
      });
    },
    setUserStatus(id: string, active: boolean): Promise<AuthUser> {
      return request<AuthUser>(`/users/${id}/status`, authUserSchema, {
        method: "PATCH",
        body: JSON.stringify({ active }),
      });
    },
    listCustomers(query: PartyListQuery = {}) {
      const parsed = partyListQuerySchema.parse(query);
      return request("/customers" + queryString(parsed), customerPageResponseSchema);
    },
    getCustomer(id: string, query: PartyHistoryQuery = {}): Promise<CustomerDetailResponse> {
      const parsed = partyHistoryQuerySchema.parse(query);
      return request(`/customers/${id}${queryString(parsed)}`, customerDetailResponseSchema);
    },
    createCustomer(input: CustomerInput): Promise<CustomerResponse> {
      const body = customerInputSchema.parse(input);
      return request("/customers", customerResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    updateCustomer(id: string, input: CustomerUpdate): Promise<CustomerResponse> {
      const body = customerUpdateSchema.parse(input);
      return request(`/customers/${id}`, customerResponseSchema, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
    },
    archiveCustomer(id: string) {
      return request<void>(`/customers/${id}`, noContentSchema, { method: "DELETE" });
    },
    listSuppliers(query: PartyListQuery = {}) {
      const parsed = partyListQuerySchema.parse(query);
      return request("/suppliers" + queryString(parsed), supplierPageResponseSchema);
    },
    getSupplier(id: string, query: PartyHistoryQuery = {}): Promise<SupplierDetailResponse> {
      const parsed = partyHistoryQuerySchema.parse(query);
      return request(`/suppliers/${id}${queryString(parsed)}`, supplierDetailResponseSchema);
    },
    createSupplier(input: SupplierInput): Promise<SupplierResponse> {
      const body = supplierInputSchema.parse(input);
      return request("/suppliers", supplierResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    updateSupplier(id: string, input: SupplierUpdate): Promise<SupplierResponse> {
      const body = supplierUpdateSchema.parse(input);
      return request(`/suppliers/${id}`, supplierResponseSchema, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
    },
    archiveSupplier(id: string) {
      return request<void>(`/suppliers/${id}`, noContentSchema, { method: "DELETE" });
    },
    listPurchaseProducts(query: PurchaseProductQuery = {}) {
      const parsed = purchaseProductQuerySchema.parse(query);
      return request(
        `/purchases/products${queryString(parsed)}`,
        pageOf(productResponseSchema),
      );
    },
    getPurchaseConfig() {
      return request("/purchases/config", purchaseConfigSchema);
    },
    listPurchaseSuppliers(query: PurchaseSupplierQuery = {}) {
      const parsed = purchaseSupplierQuerySchema.parse(query);
      return request(
        `/purchases/suppliers${queryString(parsed)}`,
        supplierPageResponseSchema,
      );
    },
    listPurchases(query: PurchaseListQuery = {}) {
      const parsed = purchaseListQuerySchema.parse(query);
      return request(`/purchases${queryString(parsed)}`, purchasePageResponseSchema);
    },
    getPurchase(id: string): Promise<PurchaseResponse> {
      return request(`/purchases/${id}`, purchaseResponseSchema);
    },
    createPurchase(input: PurchaseInput): Promise<PurchaseResponse> {
      const body = purchaseInputSchema.parse(input);
      return request("/purchases", purchaseResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    recordPurchasePayment(id: string, input: SupplierPaymentInput): Promise<PurchaseResponse> {
      const body = supplierPaymentInputSchema.parse(input);
      return request(`/purchases/${id}/payments`, purchaseResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    listProducts(query: ListQuery = {}): Promise<PaginatedResponse<ProductResponse>> {
      const parsed = productListQuerySchema.parse(query);
      return request(
        `/products${queryString(parsed)}`,
        pageOf(productResponseSchema),
      );
    },
    listInventory(query: ListQuery = {}): Promise<PaginatedResponse<ProductResponse>> {
      const parsed = inventoryListQuerySchema.parse({
        ...query,
        ...(query.lowStock !== undefined ? { lowStock: String(query.lowStock) } : {}),
      });
      return request(
        `/inventory${queryString(parsed)}`,
        pageOf(productResponseSchema),
      );
    },
    listCategories(query: { search?: string; active?: boolean; page?: number; limit?: number } = {}) {
      const parsed = categoryListQuerySchema.parse({
        ...query,
        ...(query.active !== undefined ? { active: String(query.active) } : {}),
      });
      return request<PaginatedResponse<CategoryResponse>>(
        `/categories${queryString(parsed)}`,
        pageOf(categoryResponseSchema),
      );
    },
    createCategory(input: CategoryInput) {
      const body = categoryInputSchema.parse(input);
      return request<CategoryResponse>("/categories", categoryResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    updateCategory(id: string, input: CategoryUpdate) {
      const body = categoryUpdateSchema.parse(input);
      return request<CategoryResponse>(`/categories/${id}`, categoryResponseSchema, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
    },
    deleteCategory(id: string) {
      return request<void>(`/categories/${id}`, noContentSchema, { method: "DELETE" });
    },
    createProduct(input: ProductInput) {
      const body = productInputSchema.parse(input);
      return request<ProductResponse>("/products", productResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    updateProduct(id: string, input: ProductUpdate) {
      const body = productUpdateSchema.parse(input);
      return request<ProductResponse>(`/products/${id}`, productResponseSchema, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
    },
    deleteProduct(id: string) {
      return request<void>(`/products/${id}`, noContentSchema, { method: "DELETE" });
    },
    restoreProduct(id: string) {
      return request<void>(`/products/${id}/restore`, noContentSchema, { method: "POST" });
    },
    listMovements(query: MovementQuery = {}): Promise<PaginatedResponse<InventoryMovementResponse>> {
      const parsed = movementListQuerySchema.parse(query);
      return request(
        `/inventory/movements${queryString(parsed)}`,
        pageOf(inventoryMovementResponseSchema),
      );
    },
    createMovement(productId: string, input: InventoryMovementInput) {
      const body = inventoryMovementInputSchema.parse(input);
      return request<InventoryMovementResponse>(
        `/inventory/${productId}/movements`,
        inventoryMovementResponseSchema,
        { method: "POST", body: JSON.stringify(body) },
      );
    },
    getSalesConfig() {
      return request("/sales/config", salesConfigResponseSchema);
    },
    searchSaleProducts(query: { search?: string; limit?: number } = {}) {
      const parsed = saleProductSearchQuerySchema.parse(query);
      return request(
        `/sales/products${queryString({ search: parsed.search, limit: parsed.limit })}`,
        pageOf(productResponseSchema),
      );
    },
    createSale(input: CheckoutInput): Promise<InvoiceResponse> {
      const body = checkoutInputSchema.parse(input);
      return request("/sales", invoiceResponseSchema, {
        method: "POST",
        body: JSON.stringify(body),
      });
    },
    listSales(query: SalesListQuery = {}) {
      const parsed = salesListQuerySchema.parse(query);
      return request(
        `/sales${queryString({
          search: parsed.search,
          paymentMethod: parsed.paymentMethod,
          status: parsed.status,
          startDate: parsed.startDate,
          endDate: parsed.endDate,
          page: parsed.page,
          limit: parsed.limit,
        })}`,
        salesPageResponseSchema(invoiceResponseSchema),
      );
    },
    listInvoices(query: SalesListQuery = {}) {
      const parsed = salesListQuerySchema.parse(query);
      return request(
        `/invoices${queryString({
          search: parsed.search,
          paymentMethod: parsed.paymentMethod,
          status: parsed.status,
          startDate: parsed.startDate,
          endDate: parsed.endDate,
          page: parsed.page,
          limit: parsed.limit,
        })}`,
        salesPageResponseSchema(invoiceResponseSchema),
      );
    },
    getInvoice(invoiceNumber: string) {
      return request(`/invoices/${encodeURIComponent(invoiceNumber)}`, invoiceResponseSchema);
    },
    listExpenseCategories() {
      return request("/expenses/categories", z.array(z.object({
        id: z.string(), name: z.object({ en: z.string(), ar: z.string() }), active: z.boolean(),
      })));
    },
    createExpenseCategory(input: { name: { en: string; ar: string }; active?: boolean }) {
      return request("/expenses/categories", z.object({ id: z.string(), name: z.object({ en: z.string(), ar: z.string() }), active: z.boolean() }), {
        method: "POST", body: JSON.stringify(input),
      });
    },
    listExpenses(query: Record<string, unknown> = {}) {
      const parsed = expenseQuerySchema.parse(query);
      return request(`/expenses${queryString(parsed)}`, z.object({
        items: z.array(z.object({
          id: z.string(), categoryId: z.string(),
          category: z.object({ name: z.object({ en: z.string(), ar: z.string() }) }),
          date: z.string(), description: z.string(), amount: z.number(),
          currency: z.string(), paymentMethod: z.string(), notes: z.string().optional(),
          reference: z.string().optional(), createdAt: z.string(),
        })),
        page: z.number(), limit: z.number(), total: z.number(), pages: z.number(),
      }));
    },
    createExpense(input: ExpenseInput) {
      return request("/expenses", z.object({ id: z.string() }), {
        method: "POST", body: JSON.stringify(expenseInputSchema.parse(input)),
      });
    },
    updateExpense(id: string, input: ExpenseUpdate) {
      return request(`/expenses/${id}`, z.object({ id: z.string(), description: z.string() }), {
        method: "PATCH", body: JSON.stringify(expenseUpdateSchema.parse(input)),
      });
    },
    deleteExpense(id: string) {
      return request<void>(`/expenses/${id}`, noContentSchema, { method: "DELETE" });
    },
    createSalesReturn(input: SalesReturnInput) {
      return request("/returns/sales", z.object({ id: z.string(), refundAmount: z.number() }), {
        method: "POST", body: JSON.stringify(salesReturnInputSchema.parse(input)),
      });
    },
    listSalesReturns() {
      return request("/returns/sales", z.object({ items: z.array(z.unknown()), total: z.number() }));
    },
    createPurchaseReturn(input: PurchaseReturnInput) {
      return request("/returns/purchases", z.object({ id: z.string(), refundAmount: z.number() }), {
        method: "POST", body: JSON.stringify(purchaseReturnInputSchema.parse(input)),
      });
    },
    listPurchaseReturns() {
      return request("/returns/purchases", z.object({ items: z.array(z.unknown()), total: z.number() }));
    },
    getSettings(): Promise<BusinessSettings> {
      return request("/settings", businessSettingsSchema);
    },
    updateSettings(input: BusinessSettings): Promise<BusinessSettings> {
      return request("/settings", businessSettingsSchema, {
        method: "PUT", body: JSON.stringify(businessSettingsSchema.parse(input)),
      });
    },
    getReportSummary(query: { startDate?: string; endDate?: string } = {}) {
      return request(`/reports/summary${queryString(query)}`, z.object({
        currency: z.string(), revenue: z.number(), salesTotal: z.number(),
        purchaseTotal: z.number(), expenses: z.number(), grossProfit: z.number(),
        netProfit: z.number(), salesRefunds: z.number(), purchaseRefunds: z.number(),
        discounts: z.number(),
      }));
    },
    getAdvancedReports(query: { startDate?: string; endDate?: string; period?: "day" | "week" | "month" } = {}) {
      const parsed = reportQuerySchema.parse(query);
      return request(`/reports/advanced${queryString(parsed)}`, z.object({
        currency: z.string(),
        period: z.enum(["day", "week", "month"]),
        salesByPeriod: z.array(z.object({ period: z.string(), sales: z.number(), discounts: z.number(), count: z.number() })),
        salesByProduct: z.array(z.object({ productId: z.string(), sku: z.string(), name: z.object({ en: z.string(), ar: z.string() }), quantity: z.number(), sales: z.number() })),
        salesByCategory: z.array(z.object({ categoryId: z.string(), name: z.object({ en: z.string(), ar: z.string() }).nullable(), quantity: z.number(), sales: z.number() })),
        salesByCustomer: z.array(z.object({ customerId: z.string(), name: z.object({ en: z.string(), ar: z.string() }).nullable(), sales: z.number(), count: z.number() })),
        bestSellingProducts: z.array(z.object({ productId: z.string(), sku: z.string(), name: z.object({ en: z.string(), ar: z.string() }), quantity: z.number() })),
        paymentMethods: z.array(z.object({ method: z.string(), amount: z.number(), count: z.number() })),
        inventory: z.array(z.object({ productId: z.string(), sku: z.string(), name: z.object({ en: z.string(), ar: z.string() }), quantity: z.number(), lowStock: z.boolean(), cost: z.number(), valuation: z.number() })),
        inventoryMovements: z.array(z.object({ _id: z.string(), quantityIn: z.number(), quantityOut: z.number(), movements: z.number() })),
      }));
    },
    createCustomerPayment(input: CustomerPaymentInput) {
      return request("/customer-payments", z.object({ id: z.string(), amount: z.number(), outstandingBalance: z.number() }), {
        method: "POST", body: JSON.stringify(customerPaymentInputSchema.parse(input)),
      });
    },
    getCustomerPayments(customerId: string) {
      return request(`/customers/${customerId}/payments`, z.object({
        items: z.array(z.object({ id: z.string(), saleId: z.string(), invoiceNumber: z.string(), type: z.enum(["payment", "refund"]), amount: z.number(), currency: z.string(), method: z.string(), reference: z.string().optional(), date: z.string() })),
        statement: z.array(z.object({ saleId: z.string(), invoiceNumber: z.string(), date: z.string(), total: z.number(), paid: z.number(), refund: z.number(), outstandingBalance: z.number(), currency: z.string() })),
      }));
    },
    updateExpenseCategory(id: string, input: { name?: { en: string; ar: string }; active?: boolean }) {
      return request(`/expenses/categories/${id}`, z.object({ id: z.string(), name: z.object({ en: z.string(), ar: z.string() }), active: z.boolean() }), {
        method: "PATCH", body: JSON.stringify(input),
      });
    },
    deleteExpenseCategory(id: string) {
      return request<void>(`/expenses/categories/${id}`, noContentSchema, { method: "DELETE" });
    },
  };
}
