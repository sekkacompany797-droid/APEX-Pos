import { Router } from "express";
import mongoose, { Types } from "mongoose";
import {
  expenseInputSchema,
  expenseQuerySchema,
  expenseUpdateSchema,
  expenseCategorySchema,
  salesReturnInputSchema,
  purchaseReturnInputSchema,
  businessSettingsSchema,
  reportQuerySchema,
  toMinorUnits,
  fromMinorUnits,
} from "@apex-pos/shared";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { Expense, ExpenseCategory } from "../models/expense.js";
import { SalesReturn, PurchaseReturn } from "../models/return.js";
import { Sale } from "../models/sale.js";
import { Purchase } from "../models/purchase.js";
import { Inventory } from "../models/inventory.js";
import { InventoryMovement } from "../models/inventory-movement.js";
import { Product } from "../models/product.js";
import { BusinessSettings } from "../models/settings.js";
import { env } from "../config/env.js";
import { SupplierLedgerEntry } from "../models/supplier-ledger-entry.js";
import { CustomerPayment } from "../models/customer-payment.js";

export const businessRouter = Router();
businessRouter.use(authenticate);

function objectId(value: string) {
  if (!/^[a-f\d]{24}$/i.test(value)) throw new HttpError(400, "invalid_identifier");
  return new Types.ObjectId(value);
}

businessRouter.get("/expenses/categories", requirePermission("expenses:read"), async (_request, response) => {
  const categories = await ExpenseCategory.find().sort({ "name.en": 1 });
  response.json(categories.map((c) => ({ id: c._id.toString(), name: c.name, active: c.active })));
});

businessRouter.post("/expenses/categories", requirePermission("expenses:write"), async (request, response) => {
  const input = expenseCategorySchema.parse(request.body);
  const category = await new ExpenseCategory(input).save();
  response.status(201).json({ id: category._id.toString(), name: category.name, active: category.active });
});

businessRouter.patch("/expenses/categories/:id", requirePermission("expenses:write"), async (request, response) => {
  const input = expenseCategorySchema.partial().parse(request.body);
  if (Object.keys(input).length === 0) throw new HttpError(400, "empty_update");
  const category = await ExpenseCategory.findByIdAndUpdate(
    objectId(request.params.id),
    { $set: input },
    { new: true, runValidators: true },
  );
  if (!category) throw new HttpError(404, "expense_category_not_found");
  response.json({ id: category._id.toString(), name: category.name, active: category.active });
});

businessRouter.delete("/expenses/categories/:id", requirePermission("expenses:write"), async (request, response) => {
  const categoryId = objectId(request.params.id);
  const inUse = await Expense.exists({ categoryId });
  if (inUse) {
    await ExpenseCategory.findByIdAndUpdate(categoryId, { $set: { active: false } });
  } else {
    await ExpenseCategory.findByIdAndDelete(categoryId);
  }
  response.status(204).end();
});

businessRouter.get("/expenses", requirePermission("expenses:read"), async (request, response) => {
  const query = expenseQuerySchema.parse(request.query);
  const filter: Record<string, unknown> = {};
  if (query.categoryId) filter.categoryId = new Types.ObjectId(query.categoryId);
  if (query.search) {
    const search = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ description: search }, { reference: search }, { notes: search }];
  }
  if (query.startDate || query.endDate) {
    const range: Record<string, Date> = {};
    if (query.startDate) range.$gte = new Date(`${query.startDate}T00:00:00.000Z`);
    if (query.endDate) {
      const nextDay = new Date(`${query.endDate}T00:00:00.000Z`);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      range.$lt = nextDay;
    }
    filter.date = range;
  }
  const [items, total] = await Promise.all([
    Expense.find(filter).sort({ date: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit),
    Expense.countDocuments(filter),
  ]);
  response.json({
    items: items.map((expense) => ({
      id: expense._id.toString(),
      categoryId: expense.categoryId.toString(),
      category: expense.categorySnapshot,
      date: expense.date.toISOString(),
      description: expense.description,
      amount: fromMinorUnits(expense.amountCents),
      currency: expense.currency,
      paymentMethod: expense.paymentMethod,
      notes: expense.notes,
      reference: expense.reference,
      createdAt: expense.createdAt.toISOString(),
    })),
    page: query.page,
    limit: query.limit,
    total,
    pages: Math.ceil(total / query.limit),
  });
});

businessRouter.post("/expenses", requirePermission("expenses:write"), async (request, response) => {
  const input = expenseInputSchema.parse(request.body);
  const actorId = new Types.ObjectId(request.principal!.id);
  if (input.idempotencyKey) {
    const previous = await Expense.findOne({ actorId, idempotencyKey: input.idempotencyKey });
    if (previous) {
      response.status(200).json({ id: previous._id.toString() });
      return;
    }
  }
  const category = await ExpenseCategory.findById(input.categoryId);
  if (!category || !category.active) throw new HttpError(404, "expense_category_not_found");
  const expense = await new Expense({
    categoryId: category._id,
    categorySnapshot: { name: category.name },
    date: new Date(`${input.date}T00:00:00.000Z`),
    description: input.description,
    amountCents: toMinorUnits(input.amount),
    currency: input.currency ?? env.SALES_CURRENCY,
    paymentMethod: input.paymentMethod,
    notes: input.notes,
    reference: input.reference,
    actorId,
    idempotencyKey: input.idempotencyKey,
  }).save();
  response.status(201).json({ id: expense._id.toString() });
});

businessRouter.patch("/expenses/:id", requirePermission("expenses:write"), async (request, response) => {
  const input = expenseUpdateSchema.parse(request.body);
  const update: Record<string, unknown> = {};
  if (input.categoryId) {
    const category = await ExpenseCategory.findById(input.categoryId);
    if (!category || !category.active) throw new HttpError(404, "expense_category_not_found");
    update.categoryId = category._id;
    update.categorySnapshot = { name: category.name };
  }
  if (input.date) update.date = new Date(`${input.date}T00:00:00.000Z`);
  if (input.description) update.description = input.description;
  if (input.amount) update.amountCents = toMinorUnits(input.amount);
  if (input.currency) update.currency = input.currency;
  if (input.paymentMethod) update.paymentMethod = input.paymentMethod;
  if (input.notes !== undefined) update.notes = input.notes;
  if (input.reference !== undefined) update.reference = input.reference;
  if (Object.keys(update).length === 0) throw new HttpError(400, "empty_update");
  const expense = await Expense.findByIdAndUpdate(request.params.id, { $set: update }, { new: true, runValidators: true });
  if (!expense) throw new HttpError(404, "expense_not_found");
  response.json({ id: expense._id.toString(), description: expense.description });
});

businessRouter.delete("/expenses/:id", requirePermission("expenses:write"), async (request, response) => {
  const deleted = await Expense.findByIdAndDelete(request.params.id);
  if (!deleted) throw new HttpError(404, "expense_not_found");
  response.status(204).end();
});

businessRouter.post("/returns/sales", requirePermission("returns:write"), async (request, response) => {
  const input = salesReturnInputSchema.parse(request.body);
  const saleId = new Types.ObjectId(input.invoiceId);
  const actorId = new Types.ObjectId(request.principal!.id);
  const previous = await SalesReturn.findOne({ actorId, idempotencyKey: input.idempotencyKey });
  if (previous) {
    response.json({ id: previous._id.toString(), refundAmount: fromMinorUnits(previous.refundAmountCents) });
    return;
  }
  const session = await mongoose.startSession();
  let resultId: Types.ObjectId | undefined;
  let refundAmountCents = 0;
  try {
    await session.withTransaction(async () => {
      const sale = await Sale.findById(saleId).session(session);
      if (!sale) throw new HttpError(404, "sale_not_found");
      const returned = await SalesReturn.aggregate([
        { $match: { saleId } },
        { $unwind: "$items" },
        { $group: { _id: "$items.productId", quantity: { $sum: "$items.quantity" } } },
      ]).session(session);
      const returnedByProduct = new Map(returned.map((row) => [row._id.toString(), row.quantity]));
      const items = [];
      for (const line of input.items) {
        const sold = sale.items.find((item) => item.productId.toString() === line.productId);
        if (!sold) throw new HttpError(422, "product_not_in_sale");
        const alreadyReturned = returnedByProduct.get(line.productId) ?? 0;
        if (alreadyReturned + line.quantity > sold.quantity) throw new HttpError(422, "return_quantity_exceeds_remaining");
        const stock = await Inventory.findOne({ productId: sold.productId }).session(session);
        if (!stock) throw new HttpError(500, "inventory_record_missing");
        refundAmountCents += sold.unitPriceCents * line.quantity;
        if (!Number.isSafeInteger(refundAmountCents)) throw new HttpError(422, "return_total_out_of_range");
        items.push({
          productId: sold.productId,
          sku: sold.sku,
          name: sold.name,
          quantity: line.quantity,
          unitAmountCents: sold.unitPriceCents,
          lineAmountCents: sold.unitPriceCents * line.quantity,
        });
        if (input.restock) {
          const newQuantity = stock.quantity + line.quantity;
          await Inventory.updateOne({ _id: stock._id, quantity: stock.quantity }, { $set: { quantity: newQuantity } }, { session });
          await new InventoryMovement({
            productId: sold.productId,
            type: "sale-return",
            quantity: line.quantity,
            previousQuantity: stock.quantity,
            newQuantity,
            reason: input.reason,
            actorId: actorId.toString(),
            saleId,
            invoiceNumber: sale.invoiceNumber,
          }).save({ session });
        }
      }
      const salesReturn = await new SalesReturn({
        saleId,
        invoiceNumber: sale.invoiceNumber,
        items,
        refundAmountCents,
        refundMethod: input.refundMethod,
        restock: input.restock,
        reason: input.reason,
        currency: sale.currency,
        actorId,
        idempotencyKey: input.idempotencyKey,
      }).save({ session });
      resultId = salesReturn._id;
      if (sale.customerId) {
        await new CustomerPayment({
          customerId: sale.customerId,
          saleId,
          invoiceNumber: sale.invoiceNumber,
          type: "refund",
          amountCents: refundAmountCents,
          currency: sale.currency,
          method: input.refundMethod ?? "cash",
          date: new Date(),
          actorId,
          idempotencyKey: `refund-${input.idempotencyKey}`,
        }).save({ session });
      }
    });
  } finally {
    await session.endSession();
  }
  if (!resultId) throw new HttpError(409, "return_transaction_failed");
  response.status(201).json({ id: resultId.toString(), refundAmount: fromMinorUnits(refundAmountCents) });
});

businessRouter.get("/returns/sales", requirePermission("returns:read"), async (request, response) => {
  const [items, total] = await Promise.all([
    SalesReturn.find().sort({ createdAt: -1 }).limit(100),
    SalesReturn.countDocuments(),
  ]);
  response.json({ items: items.map((r) => ({
    id: r._id.toString(), saleId: r.saleId.toString(), invoiceNumber: r.invoiceNumber,
    refundAmount: fromMinorUnits(r.refundAmountCents), currency: r.currency, restock: r.restock,
    reason: r.reason, createdAt: r.createdAt.toISOString(),
  })), total });
});

businessRouter.post("/returns/purchases", requirePermission("returns:write"), async (request, response) => {
  const input = purchaseReturnInputSchema.parse(request.body);
  const purchaseId = new Types.ObjectId(input.purchaseId);
  const actorId = new Types.ObjectId(request.principal!.id);
  const previous = await PurchaseReturn.findOne({ actorId, idempotencyKey: input.idempotencyKey });
  if (previous) {
    response.json({ id: previous._id.toString(), refundAmount: fromMinorUnits(previous.refundAmountCents) });
    return;
  }
  const session = await mongoose.startSession();
  let resultId: Types.ObjectId | undefined;
  let refundAmountCents = 0;
  try {
    await session.withTransaction(async () => {
      const purchase = await Purchase.findById(purchaseId).session(session);
      if (!purchase) throw new HttpError(404, "purchase_not_found");
      const returned = await PurchaseReturn.aggregate([
        { $match: { purchaseId } },
        { $unwind: "$items" },
        { $group: { _id: "$items.productId", quantity: { $sum: "$items.quantity" } } },
      ]).session(session);
      const returnedByProduct = new Map(returned.map((row) => [row._id.toString(), row.quantity]));
      const items = [];
      for (const line of input.items) {
        const purchased = purchase.items.find((item) => item.productId.toString() === line.productId);
        if (!purchased) throw new HttpError(422, "product_not_in_purchase");
        const alreadyReturned = returnedByProduct.get(line.productId) ?? 0;
        if (alreadyReturned + line.quantity > purchased.quantity) throw new HttpError(422, "return_quantity_exceeds_remaining");
        const stock = await Inventory.findOne({ productId: purchased.productId }).session(session);
        if (!stock || stock.quantity < line.quantity) throw new HttpError(409, "insufficient_stock");
        const newQuantity = stock.quantity - line.quantity;
        await Inventory.updateOne({ _id: stock._id, quantity: stock.quantity }, { $set: { quantity: newQuantity } }, { session });
        await new InventoryMovement({
          productId: purchased.productId,
          type: "purchase-return",
          quantity: -line.quantity,
          previousQuantity: stock.quantity,
          newQuantity,
          reason: input.reason,
          actorId: actorId.toString(),
          purchaseId,
          purchaseNumber: purchase.purchaseNumber,
        }).save({ session });
        refundAmountCents += purchased.unitCostCents * line.quantity;
        items.push({
          productId: purchased.productId,
          sku: purchased.sku,
          name: purchased.name,
          quantity: line.quantity,
          unitAmountCents: purchased.unitCostCents,
          lineAmountCents: purchased.unitCostCents * line.quantity,
        });
      }
      const purchaseReturn = await new PurchaseReturn({
        purchaseId,
        purchaseNumber: purchase.purchaseNumber,
        supplierId: purchase.supplierId,
        items,
        refundAmountCents,
        refundMethod: input.refundMethod,
        reason: input.reason,
        currency: purchase.currency,
        actorId,
        idempotencyKey: input.idempotencyKey,
      }).save({ session });
      resultId = purchaseReturn._id;
      const paidCents = await SupplierLedgerEntry.aggregate([
        { $match: { purchaseId, type: "payment" } },
        { $group: { _id: null, total: { $sum: "$amountCents" } } },
      ]).session(session);
      const paid = paidCents[0]?.total ?? 0;
      const outstanding = Math.max(0, purchase.totalCents - refundAmountCents - paid);
      await new SupplierLedgerEntry({
        supplierId: purchase.supplierId,
        purchaseId,
        type: "purchase-return",
        reference: purchase.purchaseNumber,
        description: input.reason,
        amountCents: refundAmountCents,
        outstandingBalanceCents: outstanding,
        currency: purchase.currency,
        method: input.refundMethod,
        idempotencyKey: input.idempotencyKey,
        idempotencyHash: undefined,
        actorId: actorId.toString(),
        date: new Date(),
      }).save({ session });
    });
  } finally {
    await session.endSession();
  }
  if (!resultId) throw new HttpError(409, "return_transaction_failed");
  response.status(201).json({ id: resultId.toString(), refundAmount: fromMinorUnits(refundAmountCents) });
});

businessRouter.get("/returns/purchases", requirePermission("returns:read"), async (_request, response) => {
  const items = await PurchaseReturn.find().sort({ createdAt: -1 }).limit(100);
  response.json({ items: items.map((r) => ({
    id: r._id.toString(), purchaseId: r.purchaseId.toString(), purchaseNumber: r.purchaseNumber,
    refundAmount: fromMinorUnits(r.refundAmountCents), currency: r.currency, reason: r.reason,
    createdAt: r.createdAt.toISOString(),
  })), total: items.length });
});

businessRouter.get("/settings", requirePermission("settings:read"), async (_request, response) => {
  let settings = await BusinessSettings.findOne({ singleton: "business" });
  if (!settings) {
    settings = await new BusinessSettings({
      singleton: "business",
      businessName: "APEX POS",
      businessNameAr: "APEX POS",
      currency: env.SALES_CURRENCY,
      taxRateBps: env.SALES_TAX_RATE_BPS,
      invoicePrefix: "APEX",
      purchasePrefix: "APEX-PUR",
      language: "en",
      paymentMethods: ["cash", "bank-transfer", "card", "cheque", "other"],
    }).save();
  }
  response.json({
    businessName: settings.businessName,
    businessNameAr: settings.businessNameAr,
    phone: settings.phone, email: settings.email, address: settings.address, taxNumber: settings.taxNumber,
    currency: settings.currency, taxRateBps: settings.taxRateBps,
    invoicePrefix: settings.invoicePrefix, purchasePrefix: settings.purchasePrefix,
    language: settings.language, paymentMethods: settings.paymentMethods,
  });
});

businessRouter.put("/settings", requirePermission("settings:write"), async (request, response) => {
  const input = businessSettingsSchema.parse(request.body);
  const settings = await BusinessSettings.findOneAndUpdate(
    { singleton: "business" },
    { $set: input },
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true },
  );
  response.json(input);
});

businessRouter.get("/reports/summary", requirePermission("reports:read"), async (request, response) => {
  const businessId = request.principal?.businessId
    ? new Types.ObjectId(request.principal.businessId)
    : null;
  const startDate = typeof request.query.startDate === "string" ? new Date(`${request.query.startDate}T00:00:00.000Z`) : undefined;
  const endDate = typeof request.query.endDate === "string" ? new Date(`${request.query.endDate}T00:00:00.000Z`) : undefined;
  const createdAt: Record<string, Date> = {};
  if (startDate) createdAt.$gte = startDate;
  if (endDate) {
    const next = new Date(endDate);
    next.setUTCDate(next.getUTCDate() + 1);
    createdAt.$lt = next;
  }
  const saleFilter: Record<string, unknown> = createdAt.$gte || createdAt.$lt ? { createdAt } : {};
  const expenseFilter: Record<string, unknown> = {};
  if (createdAt.$gte || createdAt.$lt) {
    expenseFilter.date = createdAt;
  }
  const [sales, purchases, expenses, salesReturns, purchaseReturns] = await Promise.all([
    Sale.aggregate([{ $match: { businessId, status: "completed", ...saleFilter } }, { $group: { _id: null, salesCents: { $sum: "$totalCents" }, subtotalCents: { $sum: "$subtotalCents" }, taxCents: { $sum: "$taxCents" }, discountsCents: { $sum: "$discountCents" } } }]),
    Purchase.aggregate([{ $match: { businessId, ...saleFilter } }, { $group: { _id: null, purchasesCents: { $sum: "$totalCents" } } }]),
    Expense.aggregate([{ $match: { businessId, ...expenseFilter } }, { $group: { _id: null, expensesCents: { $sum: "$amountCents" } } }]),
    SalesReturn.aggregate([{ $match: { businessId, ...(saleFilter.createdAt ? { createdAt: saleFilter.createdAt } : {}) } }, { $group: { _id: null, refundsCents: { $sum: "$refundAmountCents" } } }]),
    PurchaseReturn.aggregate([{ $match: { businessId, ...(saleFilter.createdAt ? { createdAt: saleFilter.createdAt } : {}) } }, { $group: { _id: null, refundsCents: { $sum: "$refundAmountCents" } } }]),
  ]);
  const salesRow = sales[0] ?? { salesCents: 0, subtotalCents: 0, taxCents: 0, discountsCents: 0 };
  const purchasesCents = purchases[0]?.purchasesCents ?? 0;
  const expensesCents = expenses[0]?.expensesCents ?? 0;
  const salesRefundCents = salesReturns[0]?.refundsCents ?? 0;
  const purchaseRefundCents = purchaseReturns[0]?.refundsCents ?? 0;
  const revenueCents = Math.max(0, salesRow.salesCents - salesRefundCents);
  const grossProfitCents = revenueCents - (purchasesCents - purchaseRefundCents);
  const netProfitCents = grossProfitCents - expensesCents;
  response.json({
    currency: env.SALES_CURRENCY,
    revenue: fromMinorUnits(revenueCents),
    salesTotal: fromMinorUnits(salesRow.salesCents),
    purchaseTotal: fromMinorUnits(purchasesCents),
    expenses: fromMinorUnits(expensesCents),
    grossProfit: fromMinorUnits(grossProfitCents),
    netProfit: fromMinorUnits(netProfitCents),
    salesRefunds: fromMinorUnits(salesRefundCents),
    purchaseRefunds: fromMinorUnits(purchaseRefundCents),
    discounts: fromMinorUnits(salesRow.discountsCents),
  });
});

businessRouter.get("/reports/advanced", requirePermission("reports:read"), async (request, response) => {
  const query = reportQuerySchema.parse(request.query);
  const businessId = request.principal?.businessId
    ? new Types.ObjectId(request.principal.businessId)
    : null;
  const match: Record<string, unknown> = { businessId, status: "completed" };
  if (query.startDate || query.endDate) {
    const range: Record<string, Date> = {};
    if (query.startDate) range.$gte = new Date(`${query.startDate}T00:00:00.000Z`);
    if (query.endDate) {
      const next = new Date(`${query.endDate}T00:00:00.000Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      range.$lt = next;
    }
    match.createdAt = range;
  }

  const periodFormat = query.period === "month"
    ? "%Y-%m"
    : query.period === "week"
      ? "%Y-%U"
      : "%Y-%m-%d";
  const [
    salesByPeriod,
    salesByProduct,
    salesByCustomer,
    paymentMethods,
    inventory,
    movements,
  ] = await Promise.all([
    Sale.aggregate([
      { $match: match },
      { $group: {
        _id: { $dateToString: { format: periodFormat, date: "$createdAt" } },
        salesCents: { $sum: "$totalCents" },
        discountCents: { $sum: "$discountCents" },
        count: { $sum: 1 },
      } },
      { $sort: { _id: 1 } },
    ]),
    Sale.aggregate([
      { $match: match },
      { $unwind: "$items" },
      { $group: {
        _id: "$items.productId",
        sku: { $first: "$items.sku" },
        name: { $first: "$items.name" },
        quantity: { $sum: "$items.quantity" },
        salesCents: { $sum: "$items.lineTotalCents" },
      } },
      { $sort: { quantity: -1, salesCents: -1 } },
      { $limit: 100 },
    ]),
    Sale.aggregate([
      { $match: { ...match, customerId: { $exists: true } } },
      { $group: {
        _id: "$customerId",
        name: { $first: "$customerSnapshot.name" },
        salesCents: { $sum: "$totalCents" },
        count: { $sum: 1 },
      } },
      { $sort: { salesCents: -1 } },
      { $limit: 100 },
    ]),
    Sale.aggregate([
      { $match: match },
      { $unwind: "$payments" },
      { $group: { _id: "$payments.method", amountCents: { $sum: "$payments.amountCents" }, count: { $sum: 1 } } },
      { $sort: { amountCents: -1 } },
    ]),
    (async () => {
      const [products, stocks] = await Promise.all([
        Product.find({ status: { $ne: "archived" } }).lean(),
        Inventory.find().lean(),
      ]);
      const stockByProduct = new Map(stocks.map((stock) => [stock.productId.toString(), stock]));
      return products.map((product) => {
        const stock = stockByProduct.get(product._id.toString());
        const quantity = stock?.quantity ?? 0;
        const costCents = toMinorUnits(Number(product.cost.toString()));
        return {
          productId: product._id.toString(),
          sku: product.sku,
          name: product.name,
          quantity,
          lowStock: stock ? quantity <= stock.lowStockThreshold : false,
          cost: fromMinorUnits(costCents),
          valuation: fromMinorUnits(Math.round(costCents * quantity)),
        };
      });
    })(),
    InventoryMovement.aggregate([
      { $match: { businessId } },
      ...(query.startDate || query.endDate ? [{
        $match: (() => {
          const range: Record<string, Date> = {};
          if (query.startDate) range.$gte = new Date(`${query.startDate}T00:00:00.000Z`);
          if (query.endDate) {
            const next = new Date(`${query.endDate}T00:00:00.000Z`);
            next.setUTCDate(next.getUTCDate() + 1);
            range.$lt = next;
          }
          return { createdAt: range };
        })(),
      }] : []),
      { $group: {
        _id: "$type",
        quantityIn: { $sum: { $cond: [{ $gt: ["$quantity", 0] }, "$quantity", 0] } },
        quantityOut: { $sum: { $cond: [{ $lt: ["$quantity", 0] }, { $multiply: ["$quantity", -1] }, 0] } },
        movements: { $sum: 1 },
      } },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const salesByCategory = await Sale.aggregate([
    { $match: match },
    { $unwind: "$items" },
    { $lookup: { from: "products", localField: "items.productId", foreignField: "_id", as: "product" } },
    { $unwind: { path: "$product", preserveNullAndEmptyArrays: true } },
    { $lookup: { from: "categories", localField: "product.categoryId", foreignField: "_id", as: "category" } },
    { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
    { $group: {
      _id: "$category._id",
      name: { $first: "$category.name" },
      quantity: { $sum: "$items.quantity" },
      salesCents: { $sum: "$items.lineTotalCents" },
    } },
    { $sort: { salesCents: -1 } },
  ]);

  response.json({
    currency: env.SALES_CURRENCY,
    period: query.period,
    salesByPeriod: salesByPeriod.map((row) => ({
      period: row._id,
      sales: fromMinorUnits(row.salesCents),
      discounts: fromMinorUnits(row.discountCents),
      count: row.count,
    })),
    salesByProduct: salesByProduct.map((row) => ({
      productId: row._id.toString(),
      sku: row.sku,
      name: row.name,
      quantity: row.quantity,
      sales: fromMinorUnits(row.salesCents),
    })),
    salesByCategory: salesByCategory.map((row) => ({
      categoryId: row._id?.toString() ?? "uncategorized",
      name: row.name ?? null,
      quantity: row.quantity,
      sales: fromMinorUnits(row.salesCents),
    })),
    salesByCustomer: salesByCustomer.map((row) => ({
      customerId: row._id.toString(),
      name: row.name,
      sales: fromMinorUnits(row.salesCents),
      count: row.count,
    })),
    bestSellingProducts: salesByProduct.slice(0, 10).map((row) => ({
      productId: row._id.toString(),
      sku: row.sku,
      name: row.name,
      quantity: row.quantity,
    })),
    paymentMethods: paymentMethods.map((row) => ({
      method: row._id,
      amount: fromMinorUnits(row.amountCents),
      count: row.count,
    })),
    inventory,
    inventoryMovements: movements,
  });
});
