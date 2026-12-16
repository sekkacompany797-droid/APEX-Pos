import { Schema, Types, model } from "mongoose";

export interface ProductRecord {
  businessId: Types.ObjectId | null;
  sku: string;
  barcode?: string;
  name: { en: string; ar: string };
  description: { en: string; ar: string };
  categoryId: Types.ObjectId | null;
  purchasePrice: Types.Decimal128;
  salePrice: Types.Decimal128;
  cost: Types.Decimal128;
  unit: string;
  status: "active" | "inactive" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

const localizedTextSchema = new Schema(
  {
    en: { type: String, required: true, trim: true, maxlength: 160 },
    ar: { type: String, required: true, trim: true, maxlength: 160 },
  },
  { _id: false },
);

const localizedDescriptionSchema = new Schema(
  {
    en: { type: String, default: "", maxlength: 2000 },
    ar: { type: String, default: "", maxlength: 2000 },
  },
  { _id: false },
);

const productSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
    sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 64 },
    barcode: { type: String, trim: true, maxlength: 128 },
    name: { type: localizedTextSchema, required: true },
    description: { type: localizedDescriptionSchema, default: () => ({}) },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", default: null, index: true },
    purchasePrice: { type: Schema.Types.Decimal128, required: true, min: 0 },
    salePrice: { type: Schema.Types.Decimal128, required: true, min: 0 },
    cost: { type: Schema.Types.Decimal128, required: true, min: 0 },
    unit: { type: String, required: true, trim: true, maxlength: 32 },
    status: { type: String, enum: ["active", "inactive", "archived"], default: "active", index: true },
  },
  { timestamps: true, versionKey: false },
);

productSchema.index({ businessId: 1, sku: 1 }, { unique: true });
productSchema.index({ businessId: 1, barcode: 1 }, { unique: true, sparse: true });
productSchema.index({ "name.en": 1 });
productSchema.index({ "name.ar": 1 });
productSchema.index({ createdAt: -1 });

export const Product = model<ProductRecord>("Product", productSchema);
