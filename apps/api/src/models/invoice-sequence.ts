import { Schema, Types, model } from "mongoose";

export interface InvoiceSequenceRecord {
  businessId: Types.ObjectId | null;
  period: string;
  value: number;
}

const invoiceSequenceSchema = new Schema<InvoiceSequenceRecord>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
    period: { type: String, required: true, trim: true, maxlength: 32 },
    value: { type: Number, required: true, min: 0, default: 0 },
  },
  { versionKey: false },
);
invoiceSequenceSchema.index({ businessId: 1, period: 1 }, { unique: true });

export const InvoiceSequence = model<InvoiceSequenceRecord>(
  "InvoiceSequence",
  invoiceSequenceSchema,
);
