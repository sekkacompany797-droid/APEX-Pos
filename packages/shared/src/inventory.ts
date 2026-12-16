import { z } from "zod";

const localizedTextSchema = z.object({
  en: z.string().trim().min(1).max(160),
  ar: z.string().trim().min(1).max(160),
});

const localizedDescriptionSchema = z.object({
  en: z.string().trim().max(2000).default(""),
  ar: z.string().trim().max(2000).default(""),
});

const moneySchema = z
  .number()
  .finite()
  .min(0)
  .max(1_000_000_000)
  .refine((value) => Number(value.toFixed(2)) === value, "Maximum two decimal places");
const idSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier");

export const categoryInputSchema = z.object({
  name: localizedTextSchema,
  description: localizedDescriptionSchema.optional(),
  active: z.boolean().default(true),
});

export const categoryUpdateSchema = categoryInputSchema.partial();

const productBaseSchema = z.object({
  sku: z.string().trim().min(1).max(64),
  barcode: z.string().trim().max(128).optional().default(""),
  name: localizedTextSchema,
  description: localizedDescriptionSchema.optional(),
  categoryId: idSchema.optional().or(z.literal("")),
  purchasePrice: moneySchema,
  salePrice: moneySchema,
  cost: moneySchema,
  unit: z.string().trim().min(1).max(32),
  lowStockThreshold: z.number().finite().int().min(0).max(1_000_000_000),
  initialStock: z.number().finite().int().min(0).max(1_000_000_000).default(0),
  initialStockReason: z.string().trim().max(500).optional(),
  status: z.enum(["active", "inactive"]).default("active"),
});

export const productInputSchema = productBaseSchema.superRefine((input, context) => {
  if (input.initialStock > 0 && (input.initialStockReason?.length ?? 0) < 2) {
    context.addIssue({
      code: "custom",
      path: ["initialStockReason"],
      message: "An opening stock reason is required",
    });
  }
});

export const productUpdateSchema = productBaseSchema
  .omit({ initialStock: true, initialStockReason: true })
  .partial();

export const inventoryMovementInputSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.enum(["new-purchase", "customer-return", "opening-balance", "stock-correction-increase", "stock-correction-decrease", "return-to-supplier", "damaged-lost"]),
    quantity: z.number().finite().positive().max(1_000_000_000),
    reason: z.string().trim().min(2).max(500),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  }),
  z.object({
    type: z.literal("stock-in"),
    quantity: z.number().finite().positive().max(1_000_000_000),
    reason: z.string().trim().min(2).max(500),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  }),
  z.object({
    type: z.literal("stock-out"),
    quantity: z.number().finite().positive().max(1_000_000_000),
    reason: z.string().trim().min(2).max(500),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  }),
  z.object({
    type: z.literal("adjustment"),
    quantity: z.number().finite().min(0).max(1_000_000_000),
    reason: z.string().trim().min(2).max(500),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  }),
]);

export const productListQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  categoryId: idSchema.optional(),
  status: z.enum(["active", "inactive", "archived"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const categoryListQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  active: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(100),
});

export const inventoryListQuerySchema = productListQuerySchema.extend({
  lowStock: z.enum(["true", "false"]).optional(),
});

export const movementListQuerySchema = z.object({
  productId: idSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const localizedTextResponseSchema = z.object({
  en: z.string(),
  ar: z.string(),
});

export const categoryResponseSchema = z.object({
  id: idSchema,
  name: localizedTextResponseSchema,
  description: z.object({ en: z.string(), ar: z.string() }),
  active: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const productResponseSchema = z.object({
  id: idSchema,
  sku: z.string(),
  barcode: z.string(),
  name: localizedTextResponseSchema,
  description: z.object({ en: z.string(), ar: z.string() }),
  categoryId: idSchema.nullable(),
  category: categoryResponseSchema.nullable(),
  purchasePrice: moneySchema,
  salePrice: moneySchema,
  cost: moneySchema,
  unit: z.string(),
  quantity: z.number().finite().min(0),
  lowStockThreshold: z.number().finite().min(0),
  status: z.enum(["active", "inactive", "archived"]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const inventoryMovementResponseSchema = z.object({
  id: idSchema,
  productId: idSchema,
  type: z.enum(["stock-in", "stock-out", "adjustment", "sale", "sale-return", "purchase-return", "new-purchase", "customer-return", "opening-balance", "stock-correction-increase", "stock-correction-decrease", "return-to-supplier", "damaged-lost"]),
  quantity: z.number().finite(),
  previousQuantity: z.number().finite().min(0),
  newQuantity: z.number().finite().min(0),
  reason: z.string(),
  saleId: idSchema.nullable(),
  invoiceNumber: z.string().nullable(),
  purchaseId: idSchema.nullable().optional(),
  purchaseNumber: z.string().nullable().optional(),
  supplierInvoiceNumber: z.string().nullable().optional(),
  createdAt: z.string(),
});

export const paginatedResponseSchema = <T extends z.ZodType>(itemSchema: T) =>
  z.object({
    items: z.array(itemSchema),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    pages: z.number().int().nonnegative(),
  });

export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type CategoryUpdate = z.infer<typeof categoryUpdateSchema>;
export type CategoryResponse = z.infer<typeof categoryResponseSchema>;
export type ProductInput = z.infer<typeof productInputSchema>;
export type ProductUpdate = z.infer<typeof productUpdateSchema>;
export type ProductResponse = z.infer<typeof productResponseSchema>;
export type InventoryMovementInput = z.infer<typeof inventoryMovementInputSchema>;
export type InventoryMovementResponse = z.infer<typeof inventoryMovementResponseSchema>;
export type PaginatedResponse<T> = {
  items: T[];
  page: number;
  limit: number;
  total: number;
  pages: number;
};
