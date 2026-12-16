import { Router } from "express";
import { createHash } from "node:crypto";
import mongoose, { Types, type HydratedDocument } from "mongoose";
import {
  calculateWeightedCostCents,
  calculatePurchaseTotals,
  fromMinorUnits,
  purchaseInputSchema,
  purchaseListQuerySchema,
  purchasePageResponseSchema,
  purchaseProductQuerySchema,
  purchaseResponseSchema,
  purchaseSupplierQuerySchema,
  supplierPaymentInputSchema,
  toMinorUnits,
  type PurchaseResponse,
} from "@apex-pos/shared";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { Inventory } from "../models/inventory.js";
import { InventoryMovement } from "../models/inventory-movement.js";
import { Product, type ProductRecord } from "../models/product.js";
import { Purchase, PurchaseSequence, type PurchaseRecord } from "../models/purchase.js";
import { Supplier } from "../models/supplier.js";
import { SupplierLedgerEntry, type SupplierLedgerEntryRecord } from "../models/supplier-ledger-entry.js";
import { productDtoPage } from "./catalog.js";
import { supplierResponseSchema } from "@apex-pos/shared";
import { getBusinessConfig } from "../services/business-config.js";

export const purchasesRouter = Router();
purchasesRouter.use(authenticate);

function objectId(value: string | undefined) {
  if (!value || !/^[a-f\d]{24}$/i.test(value)) throw new HttpError(400, "invalid_identifier");
  return new Types.ObjectId(value);
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isDuplicateKey(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);
}

function idempotencyHash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function purchaseDto(
  purchase: HydratedDocument<PurchaseRecord>,
  payments: HydratedDocument<SupplierLedgerEntryRecord>[],
): PurchaseResponse {
  const paidCents = payments.reduce((total, payment) => total + payment.amountCents, 0);
  const outstandingCents = Math.max(0, purchase.totalCents - paidCents);
  return purchaseResponseSchema.parse({
    id: purchase._id.toString(),
    purchaseNumber: purchase.purchaseNumber,
    supplier: {
      id: purchase.supplierId.toString(),
      name: purchase.supplierSnapshot.name,
      ...(purchase.supplierSnapshot.companyName
        ? { companyName: purchase.supplierSnapshot.companyName }
        : {}),
    },
    supplierInvoiceNumber: purchase.supplierInvoiceNumber,
    invoiceDate: purchase.invoiceDate.toISOString(),
    receivedAt: purchase.receivedAt.toISOString(),
    items: purchase.items.map((item) => ({
      productId: item.productId.toString(),
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      quantity: item.quantity,
      unitCost: fromMinorUnits(item.unitCostCents),
      lineTotal: fromMinorUnits(item.lineTotalCents),
    })),
    subtotal: fromMinorUnits(purchase.subtotalCents),
    discountAmount: fromMinorUnits(purchase.discountCents),
    taxRateBps: purchase.taxRateBps,
    taxAmount: fromMinorUnits(purchase.taxCents),
    total: fromMinorUnits(purchase.totalCents),
    currency: purchase.currency,
    paidAmount: fromMinorUnits(paidCents),
    outstandingBalance: fromMinorUnits(outstandingCents),
    paymentStatus: outstandingCents === 0
      ? "paid"
      : paidCents === 0
        ? "unpaid"
        : "partially-paid",
    payments: payments
      .sort((left, right) => left.date.getTime() - right.date.getTime())
      .map((payment) => ({
        id: payment._id.toString(),
        date: payment.date.toISOString(),
        amount: fromMinorUnits(payment.amountCents),
        method: payment.method!,
        ...(payment.reference ? { reference: payment.reference } : {}),
      })),
    createdAt: purchase.createdAt.toISOString(),
  });
}

async function paymentsForPurchase(
  purchaseId: Types.ObjectId,
  session?: mongoose.ClientSession,
) {
  const query = SupplierLedgerEntry.find({ purchaseId, type: "payment" }).sort({ date: 1, _id: 1 });
  if (session) query.session(session);
  return query;
}

async function purchaseResponse(
  purchase: HydratedDocument<PurchaseRecord>,
  session?: mongoose.ClientSession,
) {
  return purchaseDto(purchase, await paymentsForPurchase(purchase._id, session));
}

async function responseForIdempotentPurchase(purchase: HydratedDocument<PurchaseRecord>) {
  return purchaseResponse(purchase);
}

async function prepareSequence(period: string, businessId: string | null) {
  try {
    await PurchaseSequence.updateOne(
      { period, businessId },
      { $setOnInsert: { value: 0, businessId } },
      { upsert: true },
    );
  } catch (error) {
    if (!isDuplicateKey(error) || !(await PurchaseSequence.exists({ period, businessId }))) throw error;
  }
}

purchasesRouter.get(
  "/purchases/config",
  requirePermission("purchases:read"),
  async (_request, response) => {
    const config = await getBusinessConfig();
    response.json({ currency: config.currency });
  },
);

purchasesRouter.get(
  "/purchases/products",
  requirePermission("purchases:read"),
  async (request, response) => {
    const query = purchaseProductQuerySchema.parse(request.query);
    const filter: Record<string, unknown> = { status: { $ne: "archived" } };
    if (query.search) {
      const exact = await Product.findOne({
        status: { $ne: "archived" },
        $or: [{ sku: query.search.toUpperCase() }, { barcode: query.search }],
      });
      if (exact) {
        response.json(await productDtoPage([exact], 1, 1, 1));
        return;
      }
      const search = new RegExp(escapeRegex(query.search), "i");
      filter.$or = [
        { sku: search },
        { barcode: search },
        { "name.en": search },
        { "name.ar": search },
      ];
    }
    const [products, total] = await Promise.all([
      Product.find(filter).sort({ "name.en": 1, _id: 1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      Product.countDocuments(filter),
    ]);
    response.json(await productDtoPage(products, query.page, query.limit, total));
  },
);

purchasesRouter.get(
  "/purchases/suppliers",
  requirePermission("purchases:read"),
  async (request, response) => {
    const query = purchaseSupplierQuerySchema.parse(request.query);
    const filter: Record<string, unknown> = { status: "active" };
    if (query.search) {
      const search = new RegExp(escapeRegex(query.search), "i");
      filter.$or = [
        { "name.en": search },
        { "name.ar": search },
        { "companyName.en": search },
        { "companyName.ar": search },
        { contactName: search },
        { phone: search },
      ];
    }
    const [suppliers, total] = await Promise.all([
      Supplier.find(filter).sort({ "name.en": 1, _id: 1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      Supplier.countDocuments(filter),
    ]);
    response.json({
      items: suppliers.map((supplier) => supplierResponseSchema.parse({
        id: supplier._id.toString(),
        name: supplier.name,
        ...(supplier.companyName ? { companyName: supplier.companyName } : {}),
        ...(supplier.contactName ? { contactName: supplier.contactName } : {}),
        ...(supplier.phone ? { phone: supplier.phone } : {}),
        ...(supplier.email ? { email: supplier.email } : {}),
        ...(supplier.address ? { address: supplier.address } : {}),
        ...(supplier.companyRegistrationNumber
          ? { companyRegistrationNumber: supplier.companyRegistrationNumber }
          : {}),
        ...(supplier.notes ? { notes: supplier.notes } : {}),
        status: supplier.status,
        createdAt: supplier.createdAt.toISOString(),
        updatedAt: supplier.updatedAt.toISOString(),
      })),
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    });
  },
);

purchasesRouter.get(
  "/purchases",
  requirePermission("purchases:read"),
  async (request, response) => {
    const query = purchaseListQuerySchema.parse(request.query);
    const filter: Record<string, unknown> = {};
    if (query.supplierId) filter.supplierId = objectId(query.supplierId);
    if (query.search) {
      const search = new RegExp(escapeRegex(query.search), "i");
      filter.$or = [
        { purchaseNumber: search },
        { supplierInvoiceNumber: search },
        { "supplierSnapshot.name.en": search },
        { "supplierSnapshot.name.ar": search },
        { "items.sku": search },
        { "items.name.en": search },
        { "items.name.ar": search },
      ];
    }
    if (query.startDate || query.endDate) {
      const date: Record<string, Date> = {};
      if (query.startDate) date.$gte = new Date(`${query.startDate}T00:00:00.000Z`);
      if (query.endDate) {
        const nextDay = new Date(`${query.endDate}T00:00:00.000Z`);
        nextDay.setUTCDate(nextDay.getUTCDate() + 1);
        date.$lt = nextDay;
      }
      filter.invoiceDate = date;
    }
    const [purchases, total] = await Promise.all([
      Purchase.find(filter)
        .sort({ invoiceDate: -1, _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      Purchase.countDocuments(filter),
    ]);
    const ledgerEntries = purchases.length
      ? await SupplierLedgerEntry.find({
          purchaseId: { $in: purchases.map(({ _id }) => _id) },
          type: "payment",
        }).sort({ date: 1, _id: 1 })
      : [];
    const paymentsByPurchase = new Map<string, HydratedDocument<SupplierLedgerEntryRecord>[]>();
    for (const payment of ledgerEntries) {
      const key = payment.purchaseId.toString();
      const current = paymentsByPurchase.get(key) ?? [];
      current.push(payment);
      paymentsByPurchase.set(key, current);
    }
    response.json(purchasePageResponseSchema.parse({
      items: purchases.map((purchase) =>
        purchaseDto(purchase, paymentsByPurchase.get(purchase._id.toString()) ?? []),
      ),
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    }));
  },
);

purchasesRouter.get(
  "/purchases/:id",
  requirePermission("purchases:read"),
  async (request, response) => {
    const purchase = await Purchase.findById(objectId(request.params.id));
    if (!purchase) throw new HttpError(404, "purchase_not_found");
    response.json(await purchaseResponse(purchase));
  },
);

purchasesRouter.post(
  "/purchases",
  requirePermission("purchases:write"),
  async (request, response) => {
    const input = purchaseInputSchema.parse(request.body);
    const actorId = request.principal!.id;
    const requestHash = idempotencyHash(input);
    const previous = await Purchase.findOne({ actorId, idempotencyKey: input.idempotencyKey });
    if (previous) {
      if (previous.idempotencyHash !== requestHash) throw new HttpError(409, "idempotency_key_conflict");
      response.json(await responseForIdempotentPurchase(previous));
      return;
    }
    const businessConfig = await getBusinessConfig();

    const receivedAt = new Date();
    const period = String(receivedAt.getUTCFullYear());
    const businessId = request.principal?.businessId ?? null;
    await prepareSequence(period, businessId);
    const session = await mongoose.startSession();
    let responseBody: PurchaseResponse | undefined;
    try {
      await session.withTransaction(async () => {
        const existing = await Purchase.findOne({ actorId, idempotencyKey: input.idempotencyKey }).session(session);
        if (existing) {
          if (existing.idempotencyHash !== requestHash) throw new HttpError(409, "idempotency_key_conflict");
          responseBody = await purchaseResponse(existing, session);
          return;
        }
        const supplier = await Supplier.findById(objectId(input.supplierId)).session(session);
        if (!supplier) throw new HttpError(404, "supplier_not_found");
        if (supplier.status !== "active") throw new HttpError(409, "supplier_archived");

        const productIds = input.items.map(({ productId }) => new Types.ObjectId(productId));
        const products = await Product.find({ _id: { $in: productIds } }).session(session);
        const stocks = await Inventory.find({ productId: { $in: productIds } }).session(session);
        const productById = new Map(products.map((product) => [product._id.toString(), product]));
        const stockByProductId = new Map(stocks.map((stock) => [stock.productId.toString(), stock]));
        const items = input.items.map(({ productId, quantity, unitCost }) => {
          const product = productById.get(productId);
          const stock = stockByProductId.get(productId);
          if (!product) throw new HttpError(404, "product_not_found");
          if (product.status === "archived") throw new HttpError(409, "product_archived");
          if (!stock) throw new HttpError(500, "inventory_record_missing");
          const unitCostCents = toMinorUnits(unitCost);
          const lineTotalCents = Math.round(unitCostCents * quantity);
          if (!Number.isSafeInteger(lineTotalCents)) {
            throw new HttpError(422, "purchase_total_out_of_range");
          }
          return {
            product,
            stock,
            productId: product._id,
            sku: product.sku,
            name: product.name,
            unit: stock.unit,
            quantity,
            unitCostCents,
            lineTotalCents,
          };
        });
        const subtotalCents = items.reduce((total, item) => total + item.lineTotalCents, 0);
        const discountCents = toMinorUnits(input.discountAmount);
        if (!Number.isSafeInteger(subtotalCents) || !Number.isSafeInteger(discountCents)) {
          throw new HttpError(422, "purchase_total_out_of_range");
        }
        if (discountCents > subtotalCents) {
          throw new HttpError(422, "discount_exceeds_subtotal");
        }
        let totals: ReturnType<typeof calculatePurchaseTotals>;
        try {
          totals = calculatePurchaseTotals(
            items.map((item) => ({ unitCost: fromMinorUnits(item.unitCostCents), quantity: item.quantity })),
            input.discountAmount,
            input.taxRateBps,
          );
        } catch (error) {
          if (error instanceof RangeError) throw new HttpError(422, "purchase_total_out_of_range");
          throw error;
        }
        if (totals.totalCents > 100_000_000_000) {
          throw new HttpError(422, "purchase_total_out_of_range");
        }

        const sequence = await PurchaseSequence.findOneAndUpdate(
          { period, businessId },
          { $inc: { value: 1 } },
          { new: true, session },
        );
        if (!sequence) throw new HttpError(500, "purchase_sequence_unavailable");
        const purchaseNumber = `APEX-PUR-${period}-${String(sequence.value).padStart(6, "0")}`;
        const purchase = new Purchase({
          supplierId: supplier._id,
          supplierSnapshot: {
            name: supplier.name,
            ...(supplier.companyName ? { companyName: supplier.companyName } : {}),
          },
          supplierInvoiceNumber: input.supplierInvoiceNumber,
          purchaseNumber,
          invoiceDate: new Date(`${input.invoiceDate}T00:00:00.000Z`),
          receivedAt,
          items: items.map(({ product, stock: _stock, ...item }) => item),
          ...totals,
          taxRateBps: input.taxRateBps,
          taxCents: totals.taxCents,
          totalCents: totals.totalCents,
          currency: businessConfig.currency,
          actorId,
          idempotencyKey: input.idempotencyKey,
          idempotencyHash: requestHash,
        });
        await purchase.save({ session });

        for (const item of items) {
          const previousQuantity = item.stock.quantity;
          const newQuantity = previousQuantity + item.quantity;
          if (!Number.isFinite(newQuantity) || newQuantity > 1_000_000_000) {
            throw new HttpError(422, "purchase_stock_out_of_range");
          }
          const updateResult = await Inventory.updateOne(
            { _id: item.stock._id, quantity: previousQuantity },
            { $set: { quantity: newQuantity } },
            { session },
          );
          if (updateResult.matchedCount !== 1) throw new HttpError(409, "inventory_changed");

          const oldCostCents = toMinorUnits(Number(item.product.cost.toString()));
          const weightedCostCents = calculateWeightedCostCents(
            oldCostCents,
            previousQuantity,
            item.unitCostCents,
            item.quantity,
          );
          item.product.purchasePrice = Types.Decimal128.fromString(
            fromMinorUnits(item.unitCostCents).toFixed(2),
          );
          item.product.cost = Types.Decimal128.fromString(fromMinorUnits(weightedCostCents).toFixed(2));
          await item.product.save({ session });

          await new InventoryMovement({
            productId: item.productId,
            type: "new-purchase",
            quantity: item.quantity,
            previousQuantity,
            newQuantity,
            reason: `Received purchase ${purchase.purchaseNumber} (supplier invoice ${purchase.supplierInvoiceNumber})`,
            actorId,
            purchaseId: purchase._id,
            purchaseNumber: purchase.purchaseNumber,
            supplierInvoiceNumber: purchase.supplierInvoiceNumber,
          }).save({ session });
        }

        await new SupplierLedgerEntry({
          supplierId: supplier._id,
          purchaseId: purchase._id,
          type: "purchase",
          reference: purchase.supplierInvoiceNumber,
          description: `Supplier invoice ${purchase.supplierInvoiceNumber}`,
          amountCents: purchase.totalCents,
          outstandingBalanceCents: purchase.totalCents,
          currency: purchase.currency,
          actorId,
          date: purchase.invoiceDate,
        }).save({ session });
        responseBody = purchaseDto(purchase, []);
      });
    } catch (error) {
      if (isDuplicateKey(error)) {
        const duplicateRetry = await Purchase.findOne({ actorId, idempotencyKey: input.idempotencyKey });
        if (duplicateRetry) {
          if (duplicateRetry.idempotencyHash !== requestHash) {
            throw new HttpError(409, "idempotency_key_conflict");
          }
          responseBody = await responseForIdempotentPurchase(duplicateRetry);
        } else {
          const keyPattern = error && typeof error === "object" && "keyPattern" in error
            ? error.keyPattern
            : undefined;
          if (keyPattern && typeof keyPattern === "object" && "supplierInvoiceNumber" in keyPattern) {
            throw new HttpError(409, "supplier_invoice_exists");
          }
          throw error;
        }
      } else {
        throw error;
      }
    } finally {
      await session.endSession();
    }
    if (!responseBody) throw new Error("Purchase transaction completed without a result");
    response.status(201).json(responseBody);
  },
);

purchasesRouter.post(
  "/purchases/:id/payments",
  requirePermission("purchases:write"),
  async (request, response) => {
    const purchaseId = objectId(request.params.id);
    const input = supplierPaymentInputSchema.parse(request.body);
    const actorId = request.principal!.id;
    const requestHash = idempotencyHash({ purchaseId: purchaseId.toString(), input });
    const amountCents = toMinorUnits(input.amount);
    const session = await mongoose.startSession();
    let responseBody: PurchaseResponse | undefined;
    try {
      await session.withTransaction(async () => {
        const duplicate = await SupplierLedgerEntry.findOne({
          actorId,
          idempotencyKey: input.idempotencyKey,
        }).session(session);
        if (duplicate) {
          if (!duplicate.purchaseId.equals(purchaseId)) {
            throw new HttpError(409, "idempotency_key_conflict");
          }
          if (duplicate.idempotencyHash !== requestHash) {
            throw new HttpError(409, "idempotency_key_conflict");
          }
          const previousPurchase = await Purchase.findById(purchaseId).session(session);
          if (!previousPurchase) throw new HttpError(404, "purchase_not_found");
          responseBody = await purchaseResponse(previousPurchase, session);
          return;
        }

        const purchase = await Purchase.findById(purchaseId).session(session);
        if (!purchase) throw new HttpError(404, "purchase_not_found");
        const priorPayments = await paymentsForPurchase(purchase._id, session);
        const paidCents = priorPayments.reduce((total, payment) => total + payment.amountCents, 0);
        const outstandingCents = purchase.totalCents - paidCents;
        if (amountCents > outstandingCents) throw new HttpError(409, "payment_exceeds_balance");

        const updateResult = await Purchase.updateOne(
          { _id: purchase._id, paymentVersion: purchase.paymentVersion },
          { $inc: { paymentVersion: 1 } },
          { session },
        );
        if (updateResult.matchedCount !== 1) throw new HttpError(409, "payment_conflict");

        const payment = new SupplierLedgerEntry({
          supplierId: purchase.supplierId,
          purchaseId: purchase._id,
          type: "payment",
          reference: input.reference || purchase.purchaseNumber,
          description: `Supplier payment for ${purchase.supplierInvoiceNumber}`,
          amountCents,
          outstandingBalanceCents: outstandingCents - amountCents,
          currency: purchase.currency,
          method: input.method,
          idempotencyKey: input.idempotencyKey,
          idempotencyHash: requestHash,
          actorId,
          date: new Date(),
        });
        await payment.save({ session });
        const allPayments = await paymentsForPurchase(purchase._id, session);
        responseBody = purchaseDto(purchase, allPayments);
      });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const existingPayment = await SupplierLedgerEntry.findOne({ actorId, idempotencyKey: input.idempotencyKey });
      if (!existingPayment) throw error;
      if (
        !existingPayment.purchaseId.equals(purchaseId) ||
        existingPayment.idempotencyHash !== requestHash
      ) {
        throw new HttpError(409, "idempotency_key_conflict");
      }
      const existingPurchase = await Purchase.findById(purchaseId);
      if (!existingPurchase) throw new HttpError(404, "purchase_not_found");
      responseBody = await purchaseResponse(existingPurchase);
    } finally {
      await session.endSession();
    }
    if (!responseBody) throw new Error("Supplier payment transaction completed without a result");
    response.json(responseBody);
  },
);
