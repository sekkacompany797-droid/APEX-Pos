import { Schema, Types, model } from "mongoose";

export interface InventoryRecord {
  businessId: Types.ObjectId | null;
  productId: Types.ObjectId;
  quantity: number;
  lowStockThreshold: number;
  unit: string;
}

const inventorySchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
      unique: true,
      index: true,
    },
    quantity: { type: Number, required: true, min: 0, default: 0 },
    lowStockThreshold: { type: Number, required: true, min: 0, default: 0 },
    unit: { type: String, required: true, trim: true, maxlength: 32 },
  },
  { timestamps: true, versionKey: false },
);

inventorySchema.index({ quantity: 1, lowStockThreshold: 1 });

export const Inventory = model<InventoryRecord>("Inventory", inventorySchema);
