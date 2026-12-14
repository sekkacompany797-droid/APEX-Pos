import { Schema, Types, model } from "mongoose";

export interface CustomerPaymentRecord {
  customerId: Types.ObjectId;
  saleId: Types.ObjectId;
  invoiceNumber: string;
  type: "payment" | "refund";
  amountCents: number;
  currency: string;
  method: "cash" | "bank-transfer" | "card" | "cheque" | "other";
  reference?: string;
  date: Date;
  actorId: Types.ObjectId;
  idempotencyKey: string;
  createdAt: Date;
}

const schema = new Schema<CustomerPaymentRecord>({
  customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
  saleId: { type: Schema.Types.ObjectId, ref: "Sale", required: true, index: true },
  invoiceNumber: { type: String, required: true },
  type: { type: String, enum: ["payment", "refund"], required: true },
  amountCents: { type: Number, required: true, min: 1 },
  currency: { type: String, required: true },
  method: { type: String, enum: ["cash", "bank-transfer", "card", "cheque", "other"], required: true },
  reference: String,
  date: { type: Date, required: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  idempotencyKey: { type: String, required: true },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });

schema.index({ actorId: 1, idempotencyKey: 1 }, { unique: true });
schema.index({ customerId: 1, date: -1 });
schema.index({ saleId: 1, date: 1 });

export const CustomerPayment = model<CustomerPaymentRecord>("CustomerPayment", schema);
