import { z } from "zod";

const idSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier");
const localizedNameSchema = z.object({ en: z.string().min(1), ar: z.string().min(1) });
const moneySchema = z
  .number()
  .finite()
  .min(0)
  .max(1_000_000_000)
  .refine((value) => Number(value.toFixed(2)) === value, "Maximum two decimal places");

export const salesConfigSchema = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  taxRateBps: z.number().int().min(0).max(10_000),
});

export const saleProductSearchQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

export const checkoutInputSchema = z.object({
  idempotencyKey: z.string().trim().min(16).max(128),
  customerId: idSchema.optional(),
  items: z
    .array(
      z.object({
        productId: idSchema,
        quantity: z
          .number()
          .positive()
          .max(100_000)
          .refine((value) => Number(value.toFixed(3)) === value, "Maximum three decimal places"),
      }),
    )
    .min(1)
    .max(100)
    .refine((items) => new Set(items.map((item) => item.productId)).size === items.length, {
      message: "Duplicate product lines are not allowed",
    }),
  discountAmount: moneySchema.default(0),
  payments: z
    .array(
      z.object({
        method: z.enum(["cash", "card"]),
        amount: moneySchema,
        reference: z.string().trim().max(128).optional(),
      }),
    )
    .min(1)
    .max(2)
    .refine((payments) => new Set(payments.map((payment) => payment.method)).size === payments.length, {
      message: "Split payments must use different payment methods",
    }),
});

export const salesListQuerySchema = z
  .object({
    search: z.string().trim().max(160).optional(),
    paymentMethod: z.enum(["cash", "card", "split"]).optional(),
    status: z.literal("completed").optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .superRefine((query, context) => {
    for (const [field, value] of [
      ["startDate", query.startDate],
      ["endDate", query.endDate],
    ] as const) {
      if (value && !isCalendarDate(value)) {
        context.addIssue({ code: "custom", path: [field], message: "Invalid calendar date" });
      }
    }
    if (query.startDate && query.endDate && query.startDate > query.endDate) {
      context.addIssue({ code: "custom", path: ["endDate"], message: "End date precedes start date" });
    }
  });

function isCalendarDate(value: string) {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

export const invoiceResponseSchema = z.object({
  id: idSchema,
  invoiceNumber: z.string().min(1).max(64),
  issuedAt: z.string().datetime(),
  cashierName: z.string().min(1).max(120),
  customer: z.object({
    id: idSchema,
    name: localizedNameSchema,
    phone: z.string().optional(),
  }).nullable().optional(),
  items: z.array(
    z.object({
      productId: idSchema,
      sku: z.string().max(64),
      name: localizedNameSchema,
      unit: z.string().max(32),
      quantity: z.number().positive(),
      unitPrice: moneySchema,
      lineTotal: moneySchema,
    }),
  ),
  subtotal: moneySchema,
  discountAmount: moneySchema,
  taxRateBps: z.number().int().min(0).max(10_000),
  taxAmount: moneySchema,
  total: moneySchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  paymentMethod: z.enum(["cash", "card", "split"]),
  payments: z.array(
    z.object({
      method: z.enum(["cash", "card"]),
      amount: moneySchema,
      reference: z.string().max(128).optional(),
    }),
  ),
  status: z.literal("completed"),
});

export const salesConfigResponseSchema = salesConfigSchema;
export const salesPageResponseSchema = <T extends z.ZodType>(itemSchema: T) =>
  z.object({
    items: z.array(itemSchema),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    pages: z.number().int().nonnegative(),
  });

export type CheckoutInput = z.infer<typeof checkoutInputSchema>;
export type InvoiceResponse = z.infer<typeof invoiceResponseSchema>;
export type SalesConfig = z.infer<typeof salesConfigSchema>;
export type SalesListQuery = z.input<typeof salesListQuerySchema>;
export type SaleProductSearchQuery = z.input<typeof saleProductSearchQuerySchema>;

export interface SaleTotals {
  subtotalCents: number;
  discountCents: number;
  taxableCents: number;
  taxCents: number;
  totalCents: number;
}

export function toMinorUnits(amount: number) {
  return Math.round((amount + Number.EPSILON) * 100);
}

export function fromMinorUnits(amount: number) {
  return amount / 100;
}

export function calculateSaleTotals(
  items: readonly { unitPrice: number; quantity: number }[],
  discountAmount: number,
  taxRateBps: number,
): SaleTotals {
  const subtotalCents = items.reduce(
    (total, item) => total + Math.round(toMinorUnits(item.unitPrice) * item.quantity),
    0,
  );
  const discountCents = toMinorUnits(discountAmount);
  const taxableCents = Math.max(0, subtotalCents - discountCents);
  const taxCents = Math.round((taxableCents * taxRateBps) / 10_000);
  return {
    subtotalCents,
    discountCents,
    taxableCents,
    taxCents,
    totalCents: taxableCents + taxCents,
  };
}

export function createIdempotencyKey() {
  const bytes = new Uint8Array(16);
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
