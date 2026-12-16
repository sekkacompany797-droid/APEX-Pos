import { Schema, Types, model } from "mongoose";

export interface InvoiceRecord {
  businessId: Types.ObjectId | null;
  saleId: Types.ObjectId;
  invoiceNumber: string;
  currency: string;
  issuedAt: Date;
  createdAt: Date;
}

const invoiceSchema = new Schema<InvoiceRecord>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
    saleId: { type: Schema.Types.ObjectId, ref: "Sale", required: true, unique: true },
    invoiceNumber: { type: String, required: true, trim: true, maxlength: 64 },
    currency: { type: String, required: true, match: /^[A-Z]{3}$/ },
    issuedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

invoiceSchema.index({ createdAt: -1, _id: -1 });
invoiceSchema.index({ businessId: 1, invoiceNumber: 1 }, { unique: true });

export const Invoice = model<InvoiceRecord>("Invoice", invoiceSchema);
