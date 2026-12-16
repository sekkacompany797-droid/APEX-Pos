import { Schema, Types, model } from "mongoose";

export interface CategoryRecord {
  businessId: Types.ObjectId | null;
  name: { en: string; ar: string };
  description: { en: string; ar: string };
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const localizedTextSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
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

const categorySchema = new Schema(
  {
    name: { type: localizedTextSchema, required: true },
    description: { type: localizedDescriptionSchema, default: () => ({}) },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, versionKey: false },
);

categorySchema.index({ "name.en": 1 });
categorySchema.index({ "name.ar": 1 });

export const Category = model<CategoryRecord>("Category", categorySchema);
