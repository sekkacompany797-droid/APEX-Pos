import { Schema, Types, model } from "mongoose";

export interface CustomerRecord {
  businessId: Types.ObjectId | null;
  name: { en: string; ar: string };
  type: "individual" | "business";
  phone?: string | undefined;
  email?: string | undefined;
  address?: string | undefined;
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

const customerSchema = new Schema<CustomerRecord>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
    name: { type: localizedNameSchema, required: true },
    type: { type: String, enum: ["individual", "business"], required: true, default: "individual" },
    phone: { type: String, trim: true, maxlength: 40 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    address: { type: String, trim: true, maxlength: 500 },
    notes: { type: String, trim: true, maxlength: 2000 },
    normalizedPhone: { type: String, select: false },
    normalizedEmail: { type: String, select: false },
    status: { type: String, enum: ["active", "archived"], required: true, default: "active" },
  },
  { timestamps: true, versionKey: false },
);

customerSchema.index(
  { businessId: 1, normalizedPhone: 1 },
  { unique: true, partialFilterExpression: { normalizedPhone: { $type: "string" } } },
);
customerSchema.index(
  { businessId: 1, normalizedEmail: 1 },
  { unique: true, partialFilterExpression: { normalizedEmail: { $type: "string" } } },
);
customerSchema.index({ status: 1, "name.en": 1 });
customerSchema.index({ status: 1, "name.ar": 1 });
customerSchema.index({ status: 1, createdAt: -1 });

export const Customer = model<CustomerRecord>("Customer", customerSchema);
