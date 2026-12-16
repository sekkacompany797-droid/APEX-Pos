import { z } from "zod";
import { toMinorUnits } from "./sales.js";

const idSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier");
const localizedNameSchema = z.object({ en: z.string().min(1), ar: z.string().min(1) });
const moneySchema = z
  .number()
  .finite()
  .min(0)
  .max(1_000_000_000)
  .refine((value) => Number(value.toFixed(2)) === value, "Maximum two decimal places");

function isCalendarDate(value: string) {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

const calendarDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isCalendarDate);
const quantitySchema = z
  .number()
  .finite()
  .positive()
  .max(1_000_000)
  .refine((value) => Number(value.toFixed(3)) === value, "Maximum three decimal places");

export const purchaseProductQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const purchaseSupplierQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const purchaseConfigSchema = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
});

export const purchaseInputSchema = z.object({
  idempotencyKey: z.string().trim().min(16).max(128),
  supplierId: idSchema,
  supplierInvoiceNumber: z.string().trim().min(1).max(64),
  invoiceDate: calendarDateSchema,
  items: z
    .array(z.object({ productId: idSchema, quantity: quantitySchema, unitCost: moneySchema }))
    .min(1)
    .max(100)
    .refine((items) => new Set(items.map((item) => item.productId)).size === items.length, {
      message: "Duplicate product lines are not allowed",
    }),
  discountAmount: moneySchema.default(0),
  taxRateBps: z.number().int().min(0).max(10_000).default(0),
});

export const supplierPaymentInputSchema = z.object({
  idempotencyKey: z.string().trim().min(16).max(128),
  amount: moneySchema.refine((value) => value > 0, "Payment must be greater than zero"),
  method: z.enum(["cash", "bank-transfer", "card", "cheque", "other"]),
  reference: z.string().trim().max(128).optional(),
});

export const purchaseListQuerySchema = z
  .object({
    search: z.string().trim().max(160).optional(),
    supplierId: idSchema.optional(),
    startDate: calendarDateSchema.optional(),
    endDate: calendarDateSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .superRefine((query, context) => {
    if (query.startDate && query.endDate && query.startDate > query.endDate) {
      context.addIssue({ code: "custom", path: ["endDate"], message: "End date precedes start date" });
    }
  });

export const purchasePaymentResponseSchema = z.object({
  id: idSchema,
  date: z.string().datetime(),
  amount: moneySchema,
  method: z.enum(["cash", "bank-transfer", "card", "cheque", "other"]),
  reference: z.string().max(128).optional(),
});

export const purchaseResponseSchema = z.object({
  id: idSchema,
  purchaseNumber: z.string().min(1).max(64),
  supplier: z.object({
    id: idSchema,
    name: localizedNameSchema,
    companyName: localizedNameSchema.optional(),
  }),
  supplierInvoiceNumber: z.string().min(1).max(64),
  invoiceDate: z.string().datetime(),
  receivedAt: z.string().datetime(),
  items: z.array(
    z.object({
      productId: idSchema,
      sku: z.string().max(64),
      name: localizedNameSchema,
      unit: z.string().max(32),
      quantity: quantitySchema,
      unitCost: moneySchema,
      lineTotal: moneySchema,
    }),
  ),
  subtotal: moneySchema,
  discountAmount: moneySchema,
  taxRateBps: z.number().int().min(0).max(10_000),
  taxAmount: moneySchema,
  total: moneySchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  paidAmount: moneySchema,
  outstandingBalance: moneySchema,
  paymentStatus: z.enum(["unpaid", "partially-paid", "paid"]),
  payments: z.array(purchasePaymentResponseSchema),
  createdAt: z.string().datetime(),
});

export const purchasePageResponseSchema = z.object({
  items: z.array(purchaseResponseSchema),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  pages: z.number().int().nonnegative(),
});

export const purchaseTotalsSchema = z.object({
  subtotalCents: z.number().int().nonnegative(),
  discountCents: z.number().int().nonnegative(),
  taxableCents: z.number().int().nonnegative(),
  taxCents: z.number().int().nonnegative(),
  totalCents: z.number().int().nonnegative(),
});

export type PurchaseInput = z.input<typeof purchaseInputSchema>;
export type PurchaseListQuery = z.input<typeof purchaseListQuerySchema>;
export type PurchaseResponse = z.infer<typeof purchaseResponseSchema>;
export type PurchaseProductQuery = z.input<typeof purchaseProductQuerySchema>;
export type PurchaseSupplierQuery = z.input<typeof purchaseSupplierQuerySchema>;
export type SupplierPaymentInput = z.infer<typeof supplierPaymentInputSchema>;

export function calculateWeightedCostCents(
  oldCostCents: number,
  previousQuantity: number,
  receivedUnitCostCents: number,
  receivedQuantity: number,
) {
  if (
    !Number.isInteger(oldCostCents) || oldCostCents < 0 ||
    !Number.isFinite(previousQuantity) || previousQuantity < 0 ||
    !Number.isInteger(receivedUnitCostCents) || receivedUnitCostCents < 0 ||
    !Number.isFinite(receivedQuantity) || receivedQuantity <= 0
  ) {
    throw new RangeError("Weighted cost contains invalid values");
  }
  const newQuantity = previousQuantity + receivedQuantity;
  if (!Number.isFinite(newQuantity) || newQuantity <= 0) {
    throw new RangeError("Weighted cost quantity is invalid");
  }
  return previousQuantity === 0
    ? receivedUnitCostCents
    : Math.round((oldCostCents * previousQuantity + receivedUnitCostCents * receivedQuantity) / newQuantity);
}

export function calculatePurchaseTotals(
  items: readonly { unitCost: number; quantity: number }[],
  discountAmount: number,
  taxRateBps: number,
) {
  if (
    !Number.isInteger(taxRateBps) ||
    taxRateBps < 0 ||
    taxRateBps > 10_000 ||
    !Number.isFinite(discountAmount) ||
    discountAmount < 0 ||
    items.some((item) =>
      !Number.isFinite(item.unitCost) ||
      item.unitCost < 0 ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0,
    )
  ) {
    throw new RangeError("Purchase totals contain invalid values");
  }
  const subtotalCents = items.reduce(
    (total, item) => total + Math.round(toMinorUnits(item.unitCost) * item.quantity),
    0,
  );
  const discountCents = toMinorUnits(discountAmount);
  if (discountCents > subtotalCents) throw new RangeError("Purchase discount exceeds subtotal");
  const taxableCents = Math.max(0, subtotalCents - discountCents);
  const taxCents = Math.round((taxableCents * taxRateBps) / 10_000);
  const totalCents = taxableCents + taxCents;
  const totals = { subtotalCents, discountCents, taxableCents, taxCents, totalCents };
  if (!Object.values(totals).every(Number.isSafeInteger)) {
    throw new RangeError("Purchase totals exceed the supported range");
  }
  return purchaseTotalsSchema.parse(totals);
}
