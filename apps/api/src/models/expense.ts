import { Schema, model, Types } from "mongoose";

export interface ExpenseRecord {
  businessId: Types.ObjectId | null;
  categoryId: Types.ObjectId;
  categorySnapshot: { name: { en: string; ar: string } };
  date: Date;
  description: string;
  amountCents: number;
  currency: string;
  paymentMethod: "cash" | "bank-transfer" | "card" | "cheque" | "other";
  notes?: string;
  reference?: string;
  actorId: Types.ObjectId;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const localized = new Schema({ en: { type: String, required: true }, ar: { type: String, required: true } }, { _id: false });
const expenseSchema = new Schema<ExpenseRecord>({
  businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
  categoryId: { type: Schema.Types.ObjectId, ref: "ExpenseCategory", required: true },
  categorySnapshot: { name: { type: localized, required: true } },
  date: { type: Date, required: true },
  description: { type: String, required: true, trim: true },
  amountCents: { type: Number, required: true, min: 1 },
  currency: { type: String, required: true, uppercase: true },
  paymentMethod: { type: String, required: true, enum: ["cash", "bank-transfer", "card", "cheque", "other"] },
  notes: String,
  reference: String,
  actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  idempotencyKey: String,
}, { timestamps: true, versionKey: false });
expenseSchema.index({ actorId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });
expenseSchema.index({ date: -1, categoryId: 1 });

export const Expense = model<ExpenseRecord>("Expense", expenseSchema);

export interface ExpenseCategoryRecord {
  businessId: Types.ObjectId | null;
  name: { en: string; ar: string };
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}
const expenseCategorySchema = new Schema<ExpenseCategoryRecord>({
  businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
  name: { type: localized, required: true },
  active: { type: Boolean, required: true, default: true },
}, { timestamps: true, versionKey: false });
expenseCategorySchema.index({ "name.en": 1 }, { unique: true });
export const ExpenseCategory = model<ExpenseCategoryRecord>("ExpenseCategory", expenseCategorySchema);
