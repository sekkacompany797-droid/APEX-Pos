import { Router } from "express";
import mongoose, { Types } from "mongoose";
import {
  inventoryListQuerySchema,
  inventoryMovementInputSchema,
  inventoryMovementResponseSchema,
  movementListQuerySchema,
  paginatedResponseSchema,
} from "@apex-pos/shared/inventory";
import { Inventory } from "../models/inventory.js";
import {
  InventoryMovement,
  type InventoryMovementRecord,
} from "../models/inventory-movement.js";
import { Product } from "../models/product.js";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { productDtoPage } from "./catalog.js";

export const inventoryRouter = Router();
inventoryRouter.use(authenticate);

function objectId(value: string | undefined) {
  if (!value || !/^[a-f\d]{24}$/i.test(value)) throw new HttpError(400, "invalid_identifier");
  return new Types.ObjectId(value);
}

function movementDto(movement: mongoose.HydratedDocument<InventoryMovementRecord>) {
  return inventoryMovementResponseSchema.parse({
    id: movement._id.toString(),
    productId: movement.productId.toString(),
    type: movement.type,
    quantity: movement.quantity,
    previousQuantity: movement.previousQuantity,
    newQuantity: movement.newQuantity,
    reason: movement.reason,
    saleId: movement.saleId?.toString() ?? null,
    invoiceNumber: movement.invoiceNumber ?? null,
    purchaseId: movement.purchaseId?.toString() ?? null,
    purchaseNumber: movement.purchaseNumber ?? null,
    supplierInvoiceNumber: movement.supplierInvoiceNumber ?? null,
    createdAt: movement.createdAt.toISOString(),
  });
}

inventoryRouter.get(
  "/inventory",
  requirePermission("inventory:read"),
  async (request, response) => {
    const query = inventoryListQuerySchema.parse(request.query);
    const filter: Record<string, unknown> = {};
    if (query.categoryId) filter.categoryId = new Types.ObjectId(query.categoryId);
    filter.status = query.status ?? { $ne: "archived" };
    if (query.search) {
      const search = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { sku: search },
        { barcode: search },
        { "name.en": search },
        { "name.ar": search },
      ];
    }

    if (query.lowStock === "true") {
      const lowStock = await Inventory.find({ $expr: { $lte: ["$quantity", "$lowStockThreshold"] } })
        .select("productId")
        .lean();
      filter._id = { $in: lowStock.map(({ productId }) => productId) };
    }

    const [products, total] = await Promise.all([
      Product.find(filter).sort({ createdAt: -1 }).skip((query.page - 1) * query.limit).limit(query.limit),
      Product.countDocuments(filter),
    ]);
    response.json(await productDtoPage(products, query.page, query.limit, total));
  },
);

inventoryRouter.get(
  "/inventory/movements",
  requirePermission("inventory:read"),
  async (request, response) => {
    const query = movementListQuerySchema.parse(request.query);
    const filter = query.productId ? { productId: new Types.ObjectId(query.productId) } : {};
    const [movements, total] = await Promise.all([
      InventoryMovement.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      InventoryMovement.countDocuments(filter),
    ]);
    response.json(
      paginatedResponseSchema(inventoryMovementResponseSchema).parse({
        items: movements.map(movementDto),
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      }),
    );
  },
);

inventoryRouter.post(
  "/inventory/:productId/movements",
  requirePermission("inventory:write"),
  async (request, response) => {
    const productId = objectId(request.params.productId);
    const input = inventoryMovementInputSchema.parse(request.body);
    const session = await mongoose.startSession();
    let responseBody: ReturnType<typeof movementDto> | undefined;
    try {
      await session.withTransaction(async () => {
        const [product, stock] = await Promise.all([
          Product.findById(productId).session(session),
          Inventory.findOne({ productId }).session(session),
        ]);
        if (!product || !stock) throw new HttpError(404, "product_not_found");
        if (product.status === "archived") throw new HttpError(409, "product_archived");
        if (stock.unit === "piece" && !Number.isInteger(input.quantity)) {
          throw new HttpError(422, "fractional_piece_quantity");
        }
        if (input.idempotencyKey) {
          const previous = await InventoryMovement.findOne({
            actorId: request.principal!.id,
            idempotencyKey: input.idempotencyKey,
          }).session(session);
          if (previous) {
            responseBody = movementDto(previous);
            return;
          }
        }

        const previousQuantity = stock.quantity;
        const isInbound = [
          "stock-in",
          "new-purchase",
          "customer-return",
          "opening-balance",
          "stock-correction-increase",
        ].includes(input.type);
        const isPhysicalDecrease = [
          "stock-out",
          "stock-correction-decrease",
          "return-to-supplier",
          "damaged-lost",
        ].includes(input.type);
        const newQuantity =
          input.type === "adjustment"
            ? input.quantity
            : isInbound
              ? previousQuantity + input.quantity
              : isPhysicalDecrease
                ? previousQuantity - input.quantity
                : input.quantity;

        if (newQuantity < 0) throw new HttpError(409, "insufficient_stock");

        const delta =
          isPhysicalDecrease
            ? -input.quantity
            : input.type === "adjustment"
              ? newQuantity - previousQuantity
              : input.quantity;
        const updateResult = await Inventory.updateOne(
          { _id: stock._id, quantity: previousQuantity },
          { $set: { quantity: newQuantity } },
          { session },
        );
        if (updateResult.matchedCount !== 1) throw new HttpError(409, "inventory_changed");

        const movement = new InventoryMovement({
          productId,
          type: input.type,
          quantity: delta,
          previousQuantity,
          newQuantity,
          reason: input.reason,
          actorId: request.principal!.id,
          ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        });
        await movement.save({ session });
        responseBody = movementDto(movement);
      });
    } finally {
      await session.endSession();
    }
    if (!responseBody) throw new Error("Inventory movement transaction completed without a result");
    response.status(201).json(responseBody);
  },
);
