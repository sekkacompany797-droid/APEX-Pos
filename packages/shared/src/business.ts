import { z } from "zod";

const localizedName = z.object({ en: z.string().trim().min(1).max(160), ar: z.string().trim().min(1).max(160) });
const money = z.number().finite().min(0).max(1_000_000_000).refine((v) => Number(v.toFixed(2)) === v);
const id = z.string().regex(/^[a-f\d]{24}$/i);

export const expenseCategorySchema = z.object({
  name: localizedName,
  active: z.boolean().default(true),
});
export const expenseInputSchema = z.object({
  idempotencyKey: z.string().trim().min(16).max(128).optional(),
  categoryId: id,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().trim().min(1).max(500),
  amount: money.refine((v) => v > 0),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  paymentMethod: z.enum(["cash", "bank-transfer", "card", "cheque", "other"]),
  notes: z.string().trim().max(2000).optional(),
  reference: z.string().trim().max(128).optional(),
});
export const expenseUpdateSchema = expenseInputSchema.omit({ idempotencyKey: true }).partial();
export const expenseQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  categoryId: id.optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const salesReturnInputSchema = z.object({
  idempotencyKey: z.string().trim().min(16).max(128),
  invoiceId: id,
  items: z.array(z.object({ productId: id, quantity: z.number().finite().positive().max(1_000_000) })).min(1),
  restock: z.boolean().default(true),
  refundMethod: z.enum(["cash", "bank-transfer", "card", "cheque", "other"]).optional(),
  reason: z.string().trim().min(2).max(500),
});
export const purchaseReturnInputSchema = z.object({
  idempotencyKey: z.string().trim().min(16).max(128),
  purchaseId: id,
  items: z.array(z.object({ productId: id, quantity: z.number().finite().positive().max(1_000_000) })).min(1),
  refundMethod: z.enum(["cash", "bank-transfer", "card", "cheque", "other"]).optional(),
  reason: z.string().trim().min(2).max(500),
});

export const businessSettingsSchema = z.object({
  businessName: z.string().trim().min(1).max(160),
  businessNameAr: z.string().trim().min(1).max(160).optional(),
  phone: z.string().trim().max(32).optional(),
  email: z.string().trim().email().max(254).optional(),
  address: z.string().trim().max(500).optional(),
  taxNumber: z.string().trim().max(80).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  taxRateBps: z.number().int().min(0).max(10_000).default(0),
  invoicePrefix: z.string().trim().min(1).max(16).default("APEX"),
  purchasePrefix: z.string().trim().min(1).max(16).default("APEX-PUR"),
  language: z.enum(["en", "ar"]).default("en"),
  paymentMethods: z.array(z.enum(["cash", "bank-transfer", "card", "cheque", "other"])).min(1).default(["cash"]),
});

export const customerPaymentInputSchema = z.object({
  idempotencyKey: z.string().trim().min(16).max(128),
  saleId: id,
  amount: money.refine((v) => v > 0),
  method: z.enum(["cash", "bank-transfer", "card", "cheque", "other"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reference: z.string().trim().max(128).optional(),
});
export const reportQuerySchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  period: z.enum(["day", "week", "month"]).default("day"),
});

export type ExpenseInput = z.infer<typeof expenseInputSchema>;
export type ExpenseUpdate = z.infer<typeof expenseUpdateSchema>;
export type SalesReturnInput = z.infer<typeof salesReturnInputSchema>;
export type PurchaseReturnInput = z.infer<typeof purchaseReturnInputSchema>;
export type BusinessSettings = z.infer<typeof businessSettingsSchema>;
export type CustomerPaymentInput = z.infer<typeof customerPaymentInputSchema>;
