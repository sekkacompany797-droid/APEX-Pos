import { Router } from "express";
import mongoose, { Types, type HydratedDocument } from "mongoose";
import {
  categoryInputSchema,
  categoryListQuerySchema,
  categoryResponseSchema,
  categoryUpdateSchema,
  paginatedResponseSchema,
  productInputSchema,
  productListQuerySchema,
  productResponseSchema,
  productUpdateSchema,
} from "@apex-pos/shared/inventory";
import { Category, type CategoryRecord } from "../models/category.js";
import { Inventory, type InventoryRecord } from "../models/inventory.js";
import { InventoryMovement } from "../models/inventory-movement.js";
import { Product, type ProductRecord } from "../models/product.js";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";

export const catalogRouter = Router();
catalogRouter.use(authenticate);

function categoryDto(category: HydratedDocument<CategoryRecord>) {
  return categoryResponseSchema.parse({
    id: category._id.toString(),
    name: category.name,
    description: category.description,
    active: category.active,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  });
}

function productDto(
  product: HydratedDocument<ProductRecord>,
  stock: HydratedDocument<InventoryRecord> | null,
  category: HydratedDocument<CategoryRecord> | null,
) {
  if (!stock) throw new HttpError(500, "inventory_record_missing");
  return productResponseSchema.parse({
    id: product._id.toString(),
    sku: product.sku,
    barcode: product.barcode ?? "",
    name: product.name,
    description: product.description,
    categoryId: product.categoryId?.toString() ?? null,
    category: category ? categoryDto(category) : null,
    purchasePrice: Number(product.purchasePrice.toString()),
    salePrice: Number(product.salePrice.toString()),
    cost: Number(product.cost.toString()),
    unit: stock.unit,
    quantity: stock.quantity,
    lowStockThreshold: stock.lowStockThreshold,
    status: product.status,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  });
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function objectId(value: string | undefined) {
  if (!value || !/^[a-f\d]{24}$/i.test(value)) throw new HttpError(400, "invalid_identifier");
  return new Types.ObjectId(value);
}

async function productDtoPage(
  products: HydratedDocument<ProductRecord>[],
  page: number,
  limit: number,
  total: number,
) {
  const productIds = products.map(({ _id }) => _id);
  const [stocks, categories] = await Promise.all([
    Inventory.find({ productId: { $in: productIds } }),
    Category.find({
      _id: { $in: products.map(({ categoryId }) => categoryId).filter(Boolean) },
    }),
  ]);
  const stockById = new Map(stocks.map((stock) => [stock.productId.toString(), stock]));
  const categoryById = new Map(categories.map((category) => [category._id.toString(), category]));
  const response = {
    items: products.map((product) =>
      productDto(
        product,
        stockById.get(product._id.toString()) ?? null,
        product.categoryId ? categoryById.get(product.categoryId.toString()) ?? null : null,
      ),
    ),
    page,
    limit,
    total,
    pages: Math.ceil(total / limit),
  };
  return paginatedResponseSchema(productResponseSchema).parse(response);
}

catalogRouter.get(
  "/categories",
  requirePermission("inventory:read"),
  async (request, response) => {
    const query = categoryListQuerySchema.parse(request.query);
    const filter: Record<string, unknown> = {};
    if (query.active) filter.active = query.active === "true";
    if (query.search) {
      const search = new RegExp(escapeRegex(query.search), "i");
      filter.$or = [{ "name.en": search }, { "name.ar": search }];
    }
    const [categories, total] = await Promise.all([
      Category.find(filter).sort({ "name.en": 1 }).skip((query.page - 1) * query.limit).limit(query.limit),
      Category.countDocuments(filter),
    ]);
    response.json(
      paginatedResponseSchema(categoryResponseSchema).parse({
        items: categories.map(categoryDto),
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      }),
    );
  },
);

catalogRouter.post(
  "/categories",
  requirePermission("inventory:write"),
  async (request, response) => {
    const input = categoryInputSchema.parse(request.body);
    const duplicate = await Category.findOne({
      $or: [
        { "name.en": { $regex: `^${escapeRegex(input.name.en.trim())}$`, $options: "i" } },
        { "name.ar": { $regex: `^${escapeRegex(input.name.ar.trim())}$`, $options: "i" } },
      ],
    });
    if (duplicate) throw new HttpError(409, "duplicate_category");
    const category = await new Category({
      ...input,
      description: input.description ?? { en: "", ar: "" },
    }).save();
    response.status(201).json(categoryDto(category));
  },
);

catalogRouter.patch(
  "/categories/:id",
  requirePermission("inventory:write"),
  async (request, response) => {
    const input = categoryUpdateSchema.parse(request.body);
    if (Object.keys(input).length === 0) throw new HttpError(400, "empty_update");
    if (input.name) {
      const duplicate = await Category.findOne({
        _id: { $ne: new Types.ObjectId(request.params.id) },
        $or: [
          { "name.en": { $regex: `^${escapeRegex(input.name.en.trim())}$`, $options: "i" } },
          { "name.ar": { $regex: `^${escapeRegex(input.name.ar.trim())}$`, $options: "i" } },
        ],
      });
      if (duplicate) throw new HttpError(409, "duplicate_category");
    }
    const category = await Category.findByIdAndUpdate(
      request.params.id,
      { $set: input },
      { new: true, runValidators: true },
    );
    if (!category) throw new HttpError(404, "category_not_found");
    response.json(categoryDto(category));
  },
);

catalogRouter.delete(
  "/categories/:id",
  requirePermission("inventory:manage"),
  async (request, response) => {
    const categoryId = objectId(request.params.id);
    if (await Product.exists({ categoryId })) {
      throw new HttpError(409, "category_has_products");
    }
    const result = await Category.findByIdAndUpdate(
      categoryId,
      { $set: { active: false } },
      { new: true },
    );
    if (!result) throw new HttpError(404, "category_not_found");
    response.status(204).end();
  },
);

catalogRouter.get(
  "/products",
  requirePermission("inventory:read"),
  async (request, response) => {
    const query = productListQuerySchema.parse(request.query);
    const filter: Record<string, unknown> = {};
    if (query.categoryId) filter.categoryId = new Types.ObjectId(query.categoryId);
    filter.status = query.status ?? { $ne: "archived" };
    if (query.search) {
      const search = new RegExp(escapeRegex(query.search), "i");
      filter.$or = [
        { sku: search },
        { barcode: search },
        { "name.en": search },
        { "name.ar": search },
      ];
    }
    const [products, total] = await Promise.all([
      Product.find(filter).sort({ createdAt: -1 }).skip((query.page - 1) * query.limit).limit(query.limit),
      Product.countDocuments(filter),
    ]);
    response.json(await productDtoPage(products, query.page, query.limit, total));
  },
);

catalogRouter.get(
  "/products/:id",
  requirePermission("inventory:read"),
  async (request, response) => {
    const product = await Product.findById(request.params.id);
    if (!product) throw new HttpError(404, "product_not_found");
    const [stock, category] = await Promise.all([
      Inventory.findOne({ productId: product._id }),
      product.categoryId ? Category.findById(product.categoryId) : null,
    ]);
    response.json(productDto(product, stock, category));
  },
);

catalogRouter.post(
  "/products",
  requirePermission("inventory:write"),
  async (request, response) => {
    const input = productInputSchema.parse(request.body);
    const categoryId = input.categoryId ? new Types.ObjectId(input.categoryId) : null;
    const session = await mongoose.startSession();
    let result: ReturnType<typeof productDto> | undefined;
    try {
      await session.withTransaction(async () => {
        if (categoryId && !(await Category.exists({ _id: categoryId, active: true }).session(session))) {
          throw new HttpError(400, "active_category_required");
        }
        const duplicate = await Product.findOne({
          $or: [
            { sku: input.sku.toUpperCase() },
            ...(input.barcode ? [{ barcode: input.barcode }] : []),
          ],
        }).session(session);
        if (duplicate) throw new HttpError(409, "duplicate_sku_or_barcode");
        const product = new Product({
          sku: input.sku.toUpperCase(),
          ...(input.barcode ? { barcode: input.barcode } : {}),
          name: input.name,
          ...(input.description ? { description: input.description } : {}),
          categoryId,
          purchasePrice: Types.Decimal128.fromString(input.purchasePrice.toString()),
          salePrice: Types.Decimal128.fromString(input.salePrice.toString()),
          cost: Types.Decimal128.fromString(input.cost.toString()),
          unit: input.unit,
          status: input.status,
        });
        await product.save({ session });
        const stock = new Inventory({
          productId: product._id,
          quantity: input.initialStock,
          lowStockThreshold: input.lowStockThreshold,
          unit: input.unit,
        });
        await stock.save({ session });
        if (input.initialStock > 0) {
          const reason = input.initialStockReason;
          if (!reason) throw new HttpError(400, "opening_stock_reason_required");
          await new InventoryMovement({
            productId: product._id,
            type: "opening-balance",
            quantity: input.initialStock,
            previousQuantity: 0,
            newQuantity: input.initialStock,
            reason,
            actorId: request.principal!.id,
          }).save({ session });
        }
        const category = categoryId ? await Category.findById(categoryId).session(session) : null;
        result = productDto(product, stock, category);
      });
    } finally {
      await session.endSession();
    }
    if (!result) throw new Error("Product creation transaction completed without a result");
    response.status(201).json(result);
  },
);

catalogRouter.patch(
  "/products/:id",
  requirePermission("inventory:write"),
  async (request, response) => {
    const input = productUpdateSchema.parse(request.body);
    if (Object.keys(input).length === 0) throw new HttpError(400, "empty_update");
    const session = await mongoose.startSession();
    let result: ReturnType<typeof productDto> | undefined;
    try {
      await session.withTransaction(async () => {
        const product = await Product.findById(request.params.id).session(session);
        if (!product) throw new HttpError(404, "product_not_found");
        if (product.status === "archived") throw new HttpError(409, "product_archived");
        const update: Partial<ProductRecord> = {};
        if (input.sku !== undefined) update.sku = input.sku.toUpperCase();
        if (input.name !== undefined) update.name = input.name;
        if (input.description !== undefined) update.description = input.description;
        if (input.categoryId !== undefined) {
          update.categoryId = input.categoryId ? new Types.ObjectId(input.categoryId) : null;
          const categoryChanged =
            update.categoryId?.toString() !== product.categoryId?.toString();
          if (
            categoryChanged &&
            update.categoryId &&
            !(await Category.exists({ _id: update.categoryId, active: true }).session(session))
          ) {
            throw new HttpError(400, "active_category_required");
          }
        }
        if (input.purchasePrice !== undefined) {
          update.purchasePrice = Types.Decimal128.fromString(input.purchasePrice.toString());
        }
        if (input.salePrice !== undefined) {
          update.salePrice = Types.Decimal128.fromString(input.salePrice.toString());
        }
        if (input.cost !== undefined) {
          update.cost = Types.Decimal128.fromString(input.cost.toString());
        }
        if (input.status !== undefined) update.status = input.status;
        if (input.unit !== undefined) update.unit = input.unit;
        if (input.barcode !== undefined) {
          if (input.barcode) product.barcode = input.barcode;
          else product.set("barcode", undefined);
        }
        Object.assign(product, update);
        await product.save({ session });
        let stock = await Inventory.findOne({ productId: product._id }).session(session);
        if (!stock) throw new HttpError(500, "inventory_record_missing");
        const stockUpdates: Partial<InventoryRecord> = {};
        if (input.lowStockThreshold !== undefined) {
          stockUpdates.lowStockThreshold = input.lowStockThreshold;
        }
        if (input.unit !== undefined) stockUpdates.unit = input.unit;
        if (Object.keys(stockUpdates).length > 0) {
          stock = await Inventory.findOneAndUpdate(
            { productId: product._id },
            { $set: stockUpdates },
            { new: true, runValidators: true, session },
          );
          if (!stock) throw new HttpError(500, "inventory_record_missing");
        }
        const category = product.categoryId
          ? await Category.findById(product.categoryId).session(session)
          : null;
        result = productDto(product, stock, category);
      });
    } finally {
      await session.endSession();
    }
    if (!result) throw new Error("Product update transaction completed without a result");
    response.json(result);
  },
);

catalogRouter.delete(
  "/products/:id",
  requirePermission("inventory:manage"),
  async (request, response) => {
    const productId = objectId(request.params.id);
    const product = await Product.findById(productId);
    if (!product) throw new HttpError(404, "product_not_found");
    if (product.status !== "archived") {
      product.status = "archived";
      await product.save();
    }
    response.status(204).end();
  },
);

catalogRouter.post(
  "/products/:id/restore",
  requirePermission("inventory:manage"),
  async (request, response) => {
    const productId = objectId(request.params.id);
    const product = await Product.findById(productId);
    if (!product) throw new HttpError(404, "product_not_found");
    if (product.status !== "archived") throw new HttpError(409, "product_not_archived");
    product.status = "inactive";
    await product.save();
    response.status(204).end();
  },
);

export { productDtoPage };
