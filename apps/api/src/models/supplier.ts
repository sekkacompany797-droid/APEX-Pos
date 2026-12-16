import { Schema, Types, model } from "mongoose";

export interface SupplierRecord {
  businessId: Types.ObjectId | null;
  name: { en: string; ar: string };
  companyName?: { en: string; ar: string } | undefined;
  contactName?: string | undefined;
  phone?: string | undefined;
  email?: string | undefined;
  address?: string | undefined;
  companyRegistrationNumber?: string | undefined;
  notes?: string | undefined;
  normalizedPhone?: string | undefined;
  normalizedEmail?: string | undefined;
  status: "active" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

const localizedNameSchema = new Schema(
  {
    en: { type: String, required: true, trim: true, maxlength: 160 },
    ar: { type: String, required: true, trim: true, maxlength: 160 },
  },
  { _id: false },
);

const supplierSchema = new Schema<SupplierRecord>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
    name: { type: localizedNameSchema, required: true },
    companyName: { type: localizedNameSchema },
    contactName: { type: String, trim: true, maxlength: 120 },
    phone: { type: String, trim: true, maxlength: 40 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    address: { type: String, trim: true, maxlength: 500 },
    companyRegistrationNumber: { type: String, trim: true, maxlength: 80 },
    notes: { type: String, trim: true, maxlength: 2000 },
    normalizedPhone: { type: String, select: false },
    normalizedEmail: { type: String, select: false },
    status: { type: String, enum: ["active", "archived"], required: true, default: "active" },
  },
  { timestamps: true, versionKey: false },
);

supplierSchema.index(
  { businessId: 1, normalizedPhone: 1 },
  { unique: true, partialFilterExpression: { normalizedPhone: { $type: "string" } } },
);
supplierSchema.index(
  { businessId: 1, normalizedEmail: 1 },
  { unique: true, partialFilterExpression: { normalizedEmail: { $type: "string" } } },
);
supplierSchema.index({ status: 1, "name.en": 1 });
supplierSchema.index({ status: 1, "name.ar": 1 });
supplierSchema.index({ status: 1, createdAt: -1 });

export const Supplier = model<SupplierRecord>("Supplier", supplierSchema);
