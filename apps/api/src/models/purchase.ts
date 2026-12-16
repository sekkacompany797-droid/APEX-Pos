import { Schema, Types, model } from "mongoose";

export interface PurchaseItemRecord {
  productId: Types.ObjectId;
  sku: string;
  name: { en: string; ar: string };
  unit: string;
  quantity: number;
  unitCostCents: number;
  lineTotalCents: number;
}

export interface PurchaseRecord {
  businessId: Types.ObjectId | null;
  supplierId: Types.ObjectId;
  supplierSnapshot: {
    name: { en: string; ar: string };
    companyName?: { en: string; ar: string };
  };
  supplierInvoiceNumber: string;
  purchaseNumber: string;
  invoiceDate: Date;
  receivedAt: Date;
  items: PurchaseItemRecord[];
  subtotalCents: number;
  discountCents: number;
  taxRateBps: number;
  taxCents: number;
  totalCents: number;
  currency: string;
  actorId: string;
  idempotencyKey: string;
  idempotencyHash: string;
  paymentVersion: number;
  createdAt: Date;
}

const localizedNameSchema = new Schema(
  {
    en: { type: String, required: true, trim: true, maxlength: 160 },
    ar: { type: String, required: true, trim: true, maxlength: 160 },
  },
  { _id: false },
);

const purchaseItemSchema = new Schema<PurchaseItemRecord>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    sku: { type: String, required: true, trim: true, maxlength: 64 },
    name: { type: localizedNameSchema, required: true },
    unit: { type: String, required: true, trim: true, maxlength: 32 },
    quantity: { type: Number, required: true, min: 0.001, max: 1_000_000 },
    unitCostCents: { type: Number, required: true, min: 0, max: 100_000_000_000 },
    lineTotalCents: { type: Number, required: true, min: 0, max: 100_000_000_000 },
  },
  { _id: false },
);

const purchaseSchema = new Schema<PurchaseRecord>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
    supplierSnapshot: {
      name: { type: localizedNameSchema, required: true },
      companyName: { type: localizedNameSchema },
    },
    supplierInvoiceNumber: { type: String, required: true, trim: true, maxlength: 64 },
    purchaseNumber: { type: String, required: true, trim: true, maxlength: 64 },
    invoiceDate: { type: Date, required: true },
    receivedAt: { type: Date, required: true },
    items: { type: [purchaseItemSchema], required: true, validate: [(items: unknown[]) => items.length > 0, "At least one item is required"] },
    subtotalCents: { type: Number, required: true, min: 0, max: 100_000_000_000 },
    discountCents: { type: Number, required: true, min: 0, max: 100_000_000_000 },
    taxRateBps: { type: Number, required: true, min: 0, max: 10_000 },
    taxCents: { type: Number, required: true, min: 0, max: 100_000_000_000 },
    totalCents: { type: Number, required: true, min: 0, max: 100_000_000_000 },
    currency: { type: String, required: true, match: /^[A-Z]{3}$/ },
    actorId: { type: String, required: true, maxlength: 128 },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 128 },
    idempotencyHash: { type: String, required: true, match: /^[a-f\d]{64}$/ },
    paymentVersion: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

purchaseSchema.index({ actorId: 1, idempotencyKey: 1 }, { unique: true });
purchaseSchema.index({ supplierId: 1, supplierInvoiceNumber: 1 }, { unique: true });
purchaseSchema.index({ supplierId: 1, invoiceDate: -1, _id: -1 });
purchaseSchema.index({ businessId: 1, purchaseNumber: 1 }, { unique: true });
purchaseSchema.index({ "supplierSnapshot.name.en": 1 });
purchaseSchema.index({ "supplierSnapshot.name.ar": 1 });

export const Purchase = model<PurchaseRecord>("Purchase", purchaseSchema);

export interface PurchaseSequenceRecord {
  businessId: Types.ObjectId | null;
  period: string;
  value: number;
}

const purchaseSequenceSchema = new Schema<PurchaseSequenceRecord>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
    period: { type: String, required: true, trim: true, maxlength: 32 },
    value: { type: Number, required: true, min: 0, default: 0 },
  },
  { versionKey: false },
);
purchaseSequenceSchema.index({ businessId: 1, period: 1 }, { unique: true });

export const PurchaseSequence = model<PurchaseSequenceRecord>(
  "PurchaseSequence",
  purchaseSequenceSchema,
);
