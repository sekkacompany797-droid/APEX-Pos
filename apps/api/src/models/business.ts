import { Schema, Types, model } from "mongoose";

export interface BusinessRecord {
  name: string;
  businessType?: string;
  email: string;
  phone?: string;
  country: string;
  city: string;
  address?: string;
  currency: string;
  timeZone: string;
  subscriptionStatus: "trial";
  ownerUserId: Types.ObjectId;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const businessSchema = new Schema<BusinessRecord>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
    businessType: { type: String, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, trim: true, maxlength: 40 },
    country: { type: String, required: true, trim: true, maxlength: 120 },
    city: { type: String, required: true, trim: true, maxlength: 120 },
    address: { type: String, trim: true, maxlength: 300 },
    currency: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
    timeZone: { type: String, required: true, trim: true, maxlength: 120, default: "UTC" },
    subscriptionStatus: { type: String, enum: ["trial"], required: true, default: "trial" },
    ownerUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, versionKey: false },
);

businessSchema.index({ email: 1 }, { unique: true });

export const Business = model<BusinessRecord>("Business", businessSchema);
