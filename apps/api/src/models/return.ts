import { Schema, model, Types } from "mongoose";

interface ReturnItemRecord {
  productId: Types.ObjectId;
  sku: string;
  name: { en: string; ar: string };
  quantity: number;
  unitAmountCents: number;
  lineAmountCents: number;
}
export interface SalesReturnRecord {
  businessId: Types.ObjectId | null;
  saleId: Types.ObjectId;
  invoiceNumber: string;
  items: ReturnItemRecord[];
  refundAmountCents: number;
  refundMethod?: "cash" | "bank-transfer" | "card" | "cheque" | "other";
  restock: boolean;
  reason: string;
  currency: string;
  actorId: Types.ObjectId;
  idempotencyKey: string;
  createdAt: Date;
}
export interface PurchaseReturnRecord {
  businessId: Types.ObjectId | null;
  purchaseId: Types.ObjectId;
  purchaseNumber: string;
  supplierId: Types.ObjectId;
  items: ReturnItemRecord[];
  refundAmountCents: number;
  refundMethod?: "cash" | "bank-transfer" | "card" | "cheque" | "other";
  reason: string;
  currency: string;
  actorId: Types.ObjectId;
  idempotencyKey: string;
  createdAt: Date;
}
const itemSchema = new Schema<ReturnItemRecord>({
  productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
  sku: { type: String, required: true },
  name: { type: new Schema({ en: String, ar: String }, { _id: false }), required: true },
  quantity: { type: Number, required: true, min: 0 },
  unitAmountCents: { type: Number, required: true, min: 0 },
  lineAmountCents: { type: Number, required: true, min: 0 },
}, { _id: false });
const salesSchema = new Schema<SalesReturnRecord>({
  businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
  saleId: { type: Schema.Types.ObjectId, ref: "Sale", required: true },
  invoiceNumber: { type: String, required: true },
  items: { type: [itemSchema], required: true },
  refundAmountCents: { type: Number, required: true, min: 0 },
  refundMethod: String,
  restock: { type: Boolean, required: true },
  reason: { type: String, required: true },
  currency: { type: String, required: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  idempotencyKey: { type: String, required: true },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });
salesSchema.index({ actorId: 1, idempotencyKey: 1 }, { unique: true });
salesSchema.index({ saleId: 1, createdAt: -1 });

const purchaseSchema = new Schema<PurchaseReturnRecord>({
  businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
  purchaseId: { type: Schema.Types.ObjectId, ref: "Purchase", required: true },
  purchaseNumber: { type: String, required: true },
  supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true },
  items: { type: [itemSchema], required: true },
  refundAmountCents: { type: Number, required: true, min: 0 },
  refundMethod: String,
  reason: { type: String, required: true },
  currency: { type: String, required: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  idempotencyKey: { type: String, required: true },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });
purchaseSchema.index({ actorId: 1, idempotencyKey: 1 }, { unique: true });
purchaseSchema.index({ purchaseId: 1, createdAt: -1 });

export const SalesReturn = model<SalesReturnRecord>("SalesReturn", salesSchema);
export const PurchaseReturn = model<PurchaseReturnRecord>("PurchaseReturn", purchaseSchema);
