import { z } from "zod";

const idSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier");
const localizedNameSchema = z.object({
  en: z.string().trim().min(1).max(160),
  ar: z.string().trim().min(1).max(160),
});
const phoneSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^[+\d٠-٩۰-۹\s().-]*$/)
  .refine(
    (value) => value === "" || [...value].filter((character) => /[0-9٠-٩۰-۹]/.test(character)).length >= 6,
  )
  .optional();
const requiredPhoneSchema = z
  .string()
  .trim()
  .min(6)
  .max(40)
  .regex(/^[+\d٠-٩۰-۹\s().-]+$/)
  .refine(
    (value) => [...value].filter((character) => /[0-9٠-٩۰-۹]/.test(character)).length >= 6,
  );
const emailSchema = z
  .union([z.string().trim().max(254).email(), z.literal("")])
  .optional();
const text = (max: number) => z.string().trim().max(max).optional();
const supplierNameSchema = z.object({
  en: z.string().trim().max(160).optional().default(""),
  ar: z.string().trim().max(160).optional().default(""),
}).superRefine((name, context) => {
  if (!name.en && !name.ar) {
    context.addIssue({
      code: "custom",
      path: ["en"],
      message: "Supplier name is required in at least one language",
    });
  }
});

export const customerInputSchema = z.object({
  name: localizedNameSchema,
  type: z.enum(["individual", "business"]).default("individual"),
  phone: phoneSchema,
  email: emailSchema,
  address: text(500),
  notes: text(2000),
});

export const customerUpdateSchema = customerInputSchema.partial();

const supplierInputBaseSchema = z.object({
  name: supplierNameSchema,
  companyName: localizedNameSchema.nullable().optional(),
  contactName: text(120),
  phone: requiredPhoneSchema,
  email: emailSchema,
  address: text(500),
  companyRegistrationNumber: text(80),
  notes: text(2000),
});

export const supplierInputSchema = supplierInputBaseSchema.superRefine((input, context) => {
  if (!input.name.en && !input.name.ar) {
    context.addIssue({
      code: "custom",
      path: ["name"],
      message: "Supplier name is required in at least one language",
    });
  }
});

export const supplierUpdateSchema = supplierInputBaseSchema.partial();

const statusSchema = z.enum(["active", "archived"]);

export const partyListQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  status: statusSchema.default("active"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const partyHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const currencyTotalSchema = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  purchaseTotal: z.number().finite().min(0),
  paidTotal: z.number().finite().min(0),
  outstandingBalance: z.number().finite().min(0),
});

export const customerSummarySchema = z.object({
  transactionCount: z.number().int().nonnegative(),
  totalsByCurrency: z.array(currencyTotalSchema),
});

export const customerTransactionSchema = z.object({
  id: idSchema,
  invoiceNumber: z.string().min(1).max(64),
  issuedAt: z.string().datetime(),
  total: z.number().finite().min(0),
  paid: z.number().finite().min(0),
  outstandingBalance: z.number().finite().min(0),
  currency: z.string().regex(/^[A-Z]{3}$/),
  paymentMethod: z.enum(["cash", "card", "split"]),
});

export const customerResponseSchema = z.object({
  id: idSchema,
  name: localizedNameSchema,
  type: z.enum(["individual", "business"]),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
  status: statusSchema,
  summary: customerSummarySchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const customerDetailResponseSchema = z.object({
  customer: customerResponseSchema,
  transactions: z.object({
    items: z.array(customerTransactionSchema),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    pages: z.number().int().nonnegative(),
  }),
});

export const supplierResponseSchema = z.object({
  id: idSchema,
  name: localizedNameSchema,
  companyName: localizedNameSchema.optional(),
  contactName: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  address: z.string().optional(),
  companyRegistrationNumber: z.string().optional(),
  notes: z.string().optional(),
  status: statusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const supplierTransactionSchema = z.object({
  id: idSchema,
  date: z.string().datetime(),
  type: z.enum(["purchase", "payment", "credit_note", "debit_note"]),
  reference: z.string().max(64),
  description: z.string().max(240),
  amount: z.number().finite().min(0),
  outstandingBalance: z.number().finite().min(0),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

export const supplierSummarySchema = z.object({
  transactionCount: z.number().int().nonnegative(),
  totalsByCurrency: z.array(currencyTotalSchema),
});

export const supplierDetailResponseSchema = z.object({
  supplier: supplierResponseSchema,
  transactions: z.object({
    items: z.array(supplierTransactionSchema),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    pages: z.number().int().nonnegative(),
  }),
  financialSummary: supplierSummarySchema.nullable(),
});

export const customerPageResponseSchema = z.object({
  items: z.array(customerResponseSchema),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  pages: z.number().int().nonnegative(),
});

export const supplierPageResponseSchema = z.object({
  items: z.array(supplierResponseSchema),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  pages: z.number().int().nonnegative(),
});

export type CustomerInput = z.infer<typeof customerInputSchema>;
export type CustomerUpdate = z.infer<typeof customerUpdateSchema>;
export type CustomerResponse = z.infer<typeof customerResponseSchema>;
export type CustomerSummary = z.infer<typeof customerSummarySchema>;
export type CustomerTransaction = z.infer<typeof customerTransactionSchema>;
export type CustomerDetailResponse = z.infer<typeof customerDetailResponseSchema>;
export type SupplierInput = z.infer<typeof supplierInputSchema>;
export type SupplierUpdate = z.infer<typeof supplierUpdateSchema>;
export type SupplierResponse = z.infer<typeof supplierResponseSchema>;
export type SupplierTransaction = z.infer<typeof supplierTransactionSchema>;
export type SupplierDetailResponse = z.infer<typeof supplierDetailResponseSchema>;
export type PartyListQuery = z.input<typeof partyListQuerySchema>;
export type PartyHistoryQuery = z.input<typeof partyHistoryQuerySchema>;
