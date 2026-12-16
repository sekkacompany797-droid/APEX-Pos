import { Schema, Types, model } from "mongoose";

export type SalePaymentMethod = "cash" | "card" | "split";

export interface SaleLineRecord {
  productId: Types.ObjectId;
  sku: string;
  name: { en: string; ar: string };
  unit: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface SalePaymentRecord {
  method: "cash" | "card";
  amountCents: number;
  reference?: string;
}

export interface SaleCustomerSnapshot {
  name: { en: string; ar: string };
  phone?: string;
}

export interface SaleRecord {
  businessId: Types.ObjectId | null;
  actorId: Types.ObjectId;
  customerId?: Types.ObjectId;
  customerSnapshot?: SaleCustomerSnapshot;
  idempotencyKey: string;
  invoiceNumber: string;
  cashierName: string;
  items: SaleLineRecord[];
  subtotalCents: number;
  discountCents: number;
  taxRateBps: number;
  taxCents: number;
  totalCents: number;
  currency: string;
  paymentMethod: SalePaymentMethod;
  payments: SalePaymentRecord[];
  status: "completed";
  createdAt: Date;
}

const localizedNameSchema = new Schema(
  {
    en: { type: String, required: true, trim: true, maxlength: 160 },
    ar: { type: String, required: true, trim: true, maxlength: 160 },
  },
  { _id: false },
);

const saleLineSchema = new Schema<SaleLineRecord>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    sku: { type: String, required: true, trim: true, maxlength: 64 },
    name: { type: localizedNameSchema, required: true },
    unit: { type: String, required: true, trim: true, maxlength: 32 },
    quantity: { type: Number, required: true, min: 0.001, max: 100_000 },
    unitPriceCents: { type: Number, required: true, min: 0 },
    lineTotalCents: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const paymentSchema = new Schema<SalePaymentRecord>(
  {
    method: { type: String, required: true, enum: ["cash", "card"] },
    amountCents: { type: Number, required: true, min: 0 },
    reference: { type: String, trim: true, maxlength: 128 },
  },
  { _id: false },
);

const customerSnapshotSchema = new Schema<SaleCustomerSnapshot>(
  {
    name: { type: localizedNameSchema, required: true },
    phone: { type: String, trim: true, maxlength: 40 },
  },
  { _id: false },
);

const saleSchema = new Schema<SaleRecord>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer" },
    customerSnapshot: { type: customerSnapshotSchema },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 128 },
    invoiceNumber: { type: String, required: true, trim: true, maxlength: 64 },
    cashierName: { type: String, required: true, trim: true, maxlength: 120 },
    items: { type: [saleLineSchema], required: true, validate: (items: SaleLineRecord[]) => items.length > 0 },
    subtotalCents: { type: Number, required: true, min: 0 },
    discountCents: { type: Number, required: true, min: 0 },
    taxRateBps: { type: Number, required: true, min: 0, max: 10_000 },
    taxCents: { type: Number, required: true, min: 0 },
    totalCents: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, match: /^[A-Z]{3}$/ },
    paymentMethod: { type: String, required: true, enum: ["cash", "card", "split"] },
    payments: { type: [paymentSchema], required: true, validate: (payments: SalePaymentRecord[]) => payments.length > 0 },
    status: { type: String, required: true, enum: ["completed"], default: "completed" },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

saleSchema.index({ actorId: 1, idempotencyKey: 1 }, { unique: true });
saleSchema.index({ businessId: 1, invoiceNumber: 1 }, { unique: true });
saleSchema.index({ createdAt: -1, _id: -1 });
saleSchema.index({ paymentMethod: 1, createdAt: -1 });
saleSchema.index({ "items.sku": 1 });
saleSchema.index({ "items.name.en": 1 });
saleSchema.index({ "items.name.ar": 1 });
saleSchema.index({ customerId: 1, createdAt: -1 });

export const Sale = model<SaleRecord>("Sale", saleSchema);
