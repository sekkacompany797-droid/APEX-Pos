import { Router } from "express";
import mongoose, { Types, type HydratedDocument } from "mongoose";
import {
  calculateSaleTotals,
  checkoutInputSchema,
  fromMinorUnits,
  invoiceResponseSchema,
  saleProductSearchQuerySchema,
  salesConfigResponseSchema,
  salesListQuerySchema,
  salesPageResponseSchema,
  toMinorUnits,
  type CheckoutInput,
} from "@apex-pos/shared";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { Inventory } from "../models/inventory.js";
import { InventoryMovement } from "../models/inventory-movement.js";
import { Invoice, type InvoiceRecord } from "../models/invoice.js";
import { InvoiceSequence } from "../models/invoice-sequence.js";
import { Product } from "../models/product.js";
import { Customer } from "../models/customer.js";
import { productDtoPage } from "./catalog.js";
import { Sale, type SaleRecord } from "../models/sale.js";
import { getBusinessConfig } from "../services/business-config.js";

export const salesRouter = Router();
salesRouter.use(authenticate);

const maximumSaleCents = 100_000_000_000;

function isDuplicateKey(error: unknown): error is { code: 11000 } {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function objectId(value: string | undefined) {
  if (!value || !/^[a-f\d]{24}$/i.test(value)) throw new HttpError(400, "invalid_identifier");
  return new Types.ObjectId(value);
}

function invoiceDto(
  sale: HydratedDocument<SaleRecord>,
  invoice: HydratedDocument<InvoiceRecord>,
) {
  return invoiceResponseSchema.parse({
    id: sale._id.toString(),
    invoiceNumber: invoice.invoiceNumber,
    issuedAt: invoice.issuedAt.toISOString(),
    cashierName: sale.cashierName,
    customer: sale.customerId && sale.customerSnapshot
      ? {
          id: sale.customerId.toString(),
          name: sale.customerSnapshot.name,
          ...(sale.customerSnapshot.phone ? { phone: sale.customerSnapshot.phone } : {}),
        }
      : null,
    items: sale.items.map((item) => ({
      productId: item.productId.toString(),
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      quantity: item.quantity,
      unitPrice: fromMinorUnits(item.unitPriceCents),
      lineTotal: fromMinorUnits(item.lineTotalCents),
    })),
    subtotal: fromMinorUnits(sale.subtotalCents),
    discountAmount: fromMinorUnits(sale.discountCents),
    taxRateBps: sale.taxRateBps,
    taxAmount: fromMinorUnits(sale.taxCents),
    total: fromMinorUnits(sale.totalCents),
    currency: sale.currency,
    paymentMethod: sale.paymentMethod,
    payments: sale.payments.map((payment) => ({
      method: payment.method,
      amount: fromMinorUnits(payment.amountCents),
      ...(payment.reference ? { reference: payment.reference } : {}),
    })),
    status: sale.status,
  });
}

async function invoiceForSale(sale: HydratedDocument<SaleRecord>) {
  const invoice = await Invoice.findOne({ saleId: sale._id });
  if (!invoice) throw new HttpError(500, "invoice_record_missing");
  return invoiceDto(sale, invoice);
}

function saleSearchFilter(query: ReturnType<typeof salesListQuerySchema.parse>) {
  const filter: Record<string, unknown> = { status: "completed" };
  if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;
  const createdAt: { $gte?: Date; $lt?: Date } = {};
  if (query.startDate) createdAt.$gte = new Date(`${query.startDate}T00:00:00.000Z`);
  if (query.endDate) {
    createdAt.$lt = new Date(`${query.endDate}T00:00:00.000Z`);
    createdAt.$lt.setUTCDate(createdAt.$lt.getUTCDate() + 1);
  }
  if (Object.keys(createdAt).length > 0) filter.createdAt = createdAt;
  if (query.search) {
    const search = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { invoiceNumber: search },
      { "items.sku": search },
      { "items.name.en": search },
      { "items.name.ar": search },
    ];
  }
  return filter;
}

async function listInvoices(query: ReturnType<typeof salesListQuerySchema.parse>) {
  const filter = saleSearchFilter(query);
  const [sales, total] = await Promise.all([
    Sale.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit),
    Sale.countDocuments(filter),
  ]);
  const invoices = await Invoice.find({ saleId: { $in: sales.map((sale) => sale._id) } });
  const invoiceBySaleId = new Map(invoices.map((invoice) => [invoice.saleId.toString(), invoice]));
  const items = sales.map((sale) => {
    const invoice = invoiceBySaleId.get(sale._id.toString());
    if (!invoice) throw new HttpError(500, "invoice_record_missing");
    return invoiceDto(sale, invoice);
  });
  return salesPageResponseSchema(invoiceResponseSchema).parse({
    items,
    page: query.page,
    limit: query.limit,
    total,
    pages: Math.ceil(total / query.limit),
  });
}

async function existingIdempotentSale(actorId: Types.ObjectId, key: string) {
  const sale = await Sale.findOne({ actorId, idempotencyKey: key });
  return sale ? invoiceForSale(sale) : null;
}

salesRouter.get(
  "/sales/products",
  requirePermission("sales:read"),
  async (request, response) => {
    const query = saleProductSearchQuerySchema.parse(request.query);
    if (query.search) {
      const exact = await Product.findOne({
        status: "active",
        $or: [{ sku: query.search.toUpperCase() }, { barcode: query.search }],
      });
      if (exact) {
        response.json(await productDtoPage([exact], 1, 1, 1));
        return;
      }
    }
    const filter: Record<string, unknown> = { status: "active" };
    if (query.search) {
      const escaped = escapeRegex(query.search);
      filter.$or = [
        { sku: new RegExp(`^${escaped.toUpperCase()}`) },
        { barcode: new RegExp(`^${escaped}`) },
        { "name.en": new RegExp(escaped, "i") },
        { "name.ar": new RegExp(escaped, "i") },
      ];
    }
    const [products, total] = await Promise.all([
      Product.find(filter).sort({ createdAt: -1 }).limit(query.limit),
      Product.countDocuments(filter),
    ]);
    response.json(await productDtoPage(products, 1, query.limit, total));
  },
);

salesRouter.get(
  "/sales/config",
  requirePermission("sales:read"),
  async (_request, response) => {
    const config = await getBusinessConfig();
    response.json(salesConfigResponseSchema.parse({
      currency: config.currency,
      taxRateBps: config.taxRateBps,
    }));
  },
);

salesRouter.post(
  "/sales",
  requirePermission("sales:write"),
  async (request, response) => {
    const input = checkoutInputSchema.parse(request.body) satisfies CheckoutInput;
    const actorId = objectId(request.principal?.id);
    if (input.discountAmount > 0 && !request.principal?.permissions.includes("sales:discount")) {
      throw new HttpError(403, "permission_denied");
    }
    if (input.customerId && !request.principal?.permissions.includes("customers:read")) {
      throw new HttpError(403, "permission_denied");
    }

    const previousSale = await existingIdempotentSale(actorId, input.idempotencyKey);
    if (previousSale) {
      response.json(previousSale);
      return;
    }
    const businessConfig = await getBusinessConfig();

    const issuedAt = new Date();
    const period = String(issuedAt.getUTCFullYear());
    let checkoutStage = "invoice_sequence_prepare";
    try {
      await InvoiceSequence.updateOne(
        { period, businessId: request.principal?.businessId ?? null },
        { $setOnInsert: { value: 0, businessId: request.principal?.businessId ?? null } },
        { upsert: true },
      );
    } catch (error) {
      if (!isDuplicateKey(error) || !(await InvoiceSequence.exists({ period }))) throw error;
    }

    checkoutStage = "start_session";
    const session = await mongoose.startSession();
    let responseBody: ReturnType<typeof invoiceDto> | undefined;
    try {
      await session.withTransaction(async () => {
        checkoutStage = "load_products_and_inventory";
        const productIds = input.items.map(({ productId }) => new Types.ObjectId(productId));
        const products = await Product.find({ _id: { $in: productIds } }).session(session);
        const stocks = await Inventory.find({ productId: { $in: productIds } }).session(session);
        const customer = input.customerId
          ? await Customer.findById(new Types.ObjectId(input.customerId)).session(session)
          : null;
        if (input.customerId && !customer) throw new HttpError(404, "customer_not_found");
        if (customer?.status === "archived") throw new HttpError(409, "customer_archived");
        const productById = new Map(products.map((product) => [product._id.toString(), product]));
        const stockByProductId = new Map(stocks.map((stock) => [stock.productId.toString(), stock]));

        checkoutStage = "build_sale_items";
        const saleItems = input.items.map(({ productId, quantity }) => {
          const product = productById.get(productId);
          if (!product) throw new HttpError(404, "product_not_found");
          if (product.status !== "active") throw new HttpError(409, "product_unavailable");
          const stock = stockByProductId.get(productId);
          if (!stock) throw new HttpError(500, "inventory_record_missing");
          if (stock.unit === "piece" && !Number.isInteger(quantity)) {
            throw new HttpError(422, "fractional_piece_quantity");
          }
          if (stock.quantity < quantity) {
            throw new HttpError(409, "insufficient_stock", {
              productId,
              available: stock.quantity,
            });
          }

          const unitPriceCents = toMinorUnits(Number(product.salePrice.toString()));
          const lineTotalCents = Math.round(unitPriceCents * quantity);
          if (!Number.isSafeInteger(lineTotalCents) || lineTotalCents > maximumSaleCents) {
            throw new HttpError(422, "sale_total_out_of_range");
          }
          return {
            productId: product._id,
            sku: product.sku,
            name: product.name,
            unit: stock.unit,
            quantity,
            unitPriceCents,
            lineTotalCents,
          };
        });

        const subtotalCents = saleItems.reduce((total, item) => total + item.lineTotalCents, 0);
        if (!Number.isSafeInteger(subtotalCents) || subtotalCents > maximumSaleCents) {
          throw new HttpError(422, "sale_total_out_of_range");
        }
        const totals = calculateSaleTotals(
          saleItems.map((item) => ({
            unitPrice: fromMinorUnits(item.unitPriceCents),
            quantity: item.quantity,
          })),
          input.discountAmount,
          businessConfig.taxRateBps,
        );
        if (totals.subtotalCents !== subtotalCents || !Number.isSafeInteger(totals.totalCents)) {
          throw new HttpError(422, "sale_total_out_of_range");
        }
        if (totals.discountCents > totals.subtotalCents) {
          throw new HttpError(422, "discount_exceeds_subtotal");
        }
        if (totals.totalCents > maximumSaleCents) {
          throw new HttpError(422, "sale_total_out_of_range");
        }

        const payments = input.payments.map((payment) => ({
          method: payment.method,
          amountCents: toMinorUnits(payment.amount),
          ...(payment.reference ? { reference: payment.reference } : {}),
        }));
        const paidCents = payments.reduce((total, payment) => total + payment.amountCents, 0);
        if (paidCents !== totals.totalCents) {
          throw new HttpError(422, "payment_total_mismatch");
        }
        const paymentMethod = payments.length > 1 ? "split" : payments[0]?.method;
        if (!paymentMethod) throw new HttpError(400, "payment_required");

        checkoutStage = "allocate_invoice_number";
        const sequence = await InvoiceSequence.findOneAndUpdate(
          { period, businessId: request.principal?.businessId ?? null },
          { $inc: { value: 1 } },
          { new: true, session },
        );
        if (!sequence) throw new HttpError(500, "invoice_sequence_unavailable");
        const invoiceNumber = `APEX-${period}-${String(sequence.value).padStart(6, "0")}`;
        const sale = new Sale({
          actorId,
          ...(customer
            ? {
                customerId: customer._id,
                customerSnapshot: {
                  name: customer.name,
                  ...(customer.phone ? { phone: customer.phone } : {}),
                },
              }
            : {}),
          idempotencyKey: input.idempotencyKey,
          invoiceNumber,
          cashierName: request.principal!.displayName,
          items: saleItems,
          subtotalCents: totals.subtotalCents,
          discountCents: totals.discountCents,
          taxRateBps: businessConfig.taxRateBps,
          taxCents: totals.taxCents,
          totalCents: totals.totalCents,
          currency: businessConfig.currency,
          paymentMethod,
          payments,
          status: "completed",
        });
        checkoutStage = "save_sale";
        await sale.save({ session });

        checkoutStage = "save_invoice";
        const invoice = new Invoice({
          saleId: sale._id,
          invoiceNumber,
          currency: businessConfig.currency,
          issuedAt,
        });
        await invoice.save({ session });

        for (const [index, item] of saleItems.entries()) {
          checkoutStage = `deduct_stock_${index + 1}`;
          const stock = stockByProductId.get(item.productId.toString());
          if (!stock) throw new HttpError(500, "inventory_record_missing");
          const newQuantity = Number((stock.quantity - item.quantity).toPrecision(15));
          const update = await Inventory.updateOne(
            { _id: stock._id, quantity: { $gte: item.quantity } },
            { $set: { quantity: newQuantity } },
            { session },
          );
          if (update.matchedCount !== 1) {
            throw new HttpError(409, "insufficient_stock", {
              productId: item.productId.toString(),
              available: stock.quantity,
            });
          }

          const movement = new InventoryMovement({
            productId: item.productId,
            type: "sale",
            quantity: -item.quantity,
            previousQuantity: stock.quantity,
            newQuantity,
            reason: invoiceNumber,
            actorId: actorId.toString(),
            saleId: sale._id,
            invoiceNumber,
          });
          checkoutStage = `save_movement_${index + 1}`;
          await movement.save({ session });
        }

        checkoutStage = "build_invoice_response";
        responseBody = invoiceDto(sale, invoice);
      });
    } catch (error) {
      const diagnostic: Record<string, unknown> = {
        stage: checkoutStage,
        name: error instanceof Error ? error.name : "UnknownError",
      };
      if (error && typeof error === "object" && "code" in error && typeof error.code === "number") {
        diagnostic.code = error.code;
      }
      if (error && typeof error === "object" && "codeName" in error && typeof error.codeName === "string") {
        diagnostic.codeName = error.codeName;
      }
      console.error("Sale checkout operation failed", diagnostic);
      if (isDuplicateKey(error)) {
        const duplicateSale = await existingIdempotentSale(actorId, input.idempotencyKey);
        if (duplicateSale) {
          response.json(duplicateSale);
          return;
        }
      }
      throw error;
    } finally {
      await session.endSession();
    }

    if (!responseBody) throw new Error("Sale transaction completed without an invoice result");
    response.status(201).json(responseBody);
  },
);

salesRouter.get(
  "/sales",
  requirePermission("sales:read"),
  async (request, response) => {
    const query = salesListQuerySchema.parse(request.query);
    response.json(await listInvoices(query));
  },
);

salesRouter.get(
  "/sales/:id",
  requirePermission("sales:read"),
  async (request, response) => {
    const sale = await Sale.findById(objectId(request.params.id));
    if (!sale) throw new HttpError(404, "sale_not_found");
    response.json(await invoiceForSale(sale));
  },
);

salesRouter.get(
  "/invoices",
  requirePermission("sales:read"),
  async (request, response) => {
    const query = salesListQuerySchema.parse(request.query);
    response.json(await listInvoices(query));
  },
);

salesRouter.get(
  "/invoices/:invoiceNumber",
  requirePermission("sales:read"),
  async (request, response) => {
    const invoice = await Invoice.findOne({ invoiceNumber: request.params.invoiceNumber });
    if (!invoice) throw new HttpError(404, "invoice_not_found");
    const sale = await Sale.findById(invoice.saleId);
    if (!sale) throw new HttpError(500, "invoice_sale_missing");
    response.json(invoiceDto(sale, invoice));
  },
);
