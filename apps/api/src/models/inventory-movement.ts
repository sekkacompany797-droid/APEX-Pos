import { Schema, Types, model } from "mongoose";

export interface InventoryMovementRecord {
  productId: Types.ObjectId;
  type: "stock-in" | "stock-out" | "adjustment" | "sale" | "sale-return" | "purchase-return";
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  reason: string;
  actorId: string;
  saleId?: Types.ObjectId;
  invoiceNumber?: string;
  purchaseId?: Types.ObjectId;
  purchaseNumber?: string;
  supplierInvoiceNumber?: string;
  createdAt: Date;
}

const inventoryMovementSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    type: { type: String, enum: ["stock-in", "stock-out", "adjustment", "sale", "sale-return", "purchase-return"], required: true },
    quantity: { type: Number, required: true },
    previousQuantity: { type: Number, required: true, min: 0 },
    newQuantity: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    actorId: { type: String, required: true, maxlength: 128 },
    saleId: { type: Schema.Types.ObjectId, ref: "Sale", index: true },
    invoiceNumber: { type: String, trim: true, maxlength: 64 },
    purchaseId: { type: Schema.Types.ObjectId, ref: "Purchase", index: true },
    purchaseNumber: { type: String, trim: true, maxlength: 64 },
    supplierInvoiceNumber: { type: String, trim: true, maxlength: 64 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

inventoryMovementSchema.index({ productId: 1, createdAt: -1 });
inventoryMovementSchema.index({ createdAt: -1 });

export const InventoryMovement = model<InventoryMovementRecord>(
  "InventoryMovement",
  inventoryMovementSchema,
);
