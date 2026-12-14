import { Schema, model } from "mongoose";

export interface InvoiceSequenceRecord {
  period: string;
  value: number;
}

const invoiceSequenceSchema = new Schema<InvoiceSequenceRecord>(
  {
    period: { type: String, required: true, unique: true, trim: true, maxlength: 32 },
    value: { type: Number, required: true, min: 0, default: 0 },
  },
  { versionKey: false },
);

export const InvoiceSequence = model<InvoiceSequenceRecord>(
  "InvoiceSequence",
  invoiceSequenceSchema,
);
