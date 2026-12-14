import { Schema, Types, model } from "mongoose";

export interface SupplierLedgerEntryRecord {
  supplierId: Types.ObjectId;
  purchaseId: Types.ObjectId;
  type: "purchase" | "payment" | "purchase-return";
  reference: string;
  description: string;
  amountCents: number;
  outstandingBalanceCents: number;
  currency: string;
  method?: "cash" | "bank-transfer" | "card" | "cheque" | "other";
  idempotencyKey?: string;
  idempotencyHash?: string;
  actorId: string;
  date: Date;
  createdAt: Date;
}

const supplierLedgerEntrySchema = new Schema<SupplierLedgerEntryRecord>(
  {
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true },
    purchaseId: { type: Schema.Types.ObjectId, ref: "Purchase", required: true },
    type: { type: String, enum: ["purchase", "payment", "purchase-return"], required: true },
    reference: { type: String, required: true, trim: true, maxlength: 64 },
    description: { type: String, required: true, trim: true, maxlength: 240 },
    amountCents: { type: Number, required: true, min: 0, max: 100_000_000_000 },
    outstandingBalanceCents: { type: Number, required: true, min: 0, max: 100_000_000_000 },
    currency: { type: String, required: true, match: /^[A-Z]{3}$/ },
    method: { type: String, enum: ["cash", "bank-transfer", "card", "cheque", "other"] },
    idempotencyKey: { type: String, trim: true, maxlength: 128 },
    idempotencyHash: { type: String, match: /^[a-f\d]{64}$/ },
    actorId: { type: String, required: true, maxlength: 128 },
    date: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

supplierLedgerEntrySchema.index({ supplierId: 1, date: -1, _id: -1 });
supplierLedgerEntrySchema.index({ purchaseId: 1, type: 1, date: 1 });
supplierLedgerEntrySchema.index(
  { actorId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

export const SupplierLedgerEntry = model<SupplierLedgerEntryRecord>(
  "SupplierLedgerEntry",
  supplierLedgerEntrySchema,
);
