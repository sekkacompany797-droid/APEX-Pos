import { Schema, Types, model } from "mongoose";

export interface BusinessSettingsRecord {
  businessId: Types.ObjectId | null;
  singleton: "business";
  businessName: string;
  businessNameAr?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxNumber?: string;
  currency: string;
  taxRateBps: number;
  invoicePrefix: string;
  purchasePrefix: string;
  language: "en" | "ar";
  paymentMethods: string[];
  updatedAt: Date;
  createdAt: Date;
}
const settingsSchema = new Schema<BusinessSettingsRecord>({
  businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
  singleton: { type: String, enum: ["business"], required: true, unique: true, default: "business" },
  businessName: { type: String, required: true, trim: true },
  businessNameAr: String,
  phone: String,
  email: String,
  address: String,
  taxNumber: String,
  currency: { type: String, required: true, uppercase: true },
  taxRateBps: { type: Number, required: true, min: 0, max: 10000 },
  invoicePrefix: { type: String, required: true, default: "APEX" },
  purchasePrefix: { type: String, required: true, default: "APEX-PUR" },
  language: { type: String, enum: ["en", "ar"], required: true, default: "en" },
  paymentMethods: { type: [String], required: true, default: ["cash"] },
}, { timestamps: true, versionKey: false });
export const BusinessSettings = model<BusinessSettingsRecord>("BusinessSettings", settingsSchema);
