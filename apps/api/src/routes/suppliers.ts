import { Router } from "express";
import type { Request, Response } from "express";
import { Types, type HydratedDocument } from "mongoose";
import {
  partyHistoryQuerySchema,
  partyListQuerySchema,
  supplierDetailResponseSchema,
  supplierInputSchema,
  supplierPageResponseSchema,
  supplierResponseSchema,
  supplierUpdateSchema,
  fromMinorUnits,
} from "@apex-pos/shared";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { Supplier, type SupplierRecord } from "../models/supplier.js";
import { contactIndexValues, normalizeEmail, normalizePhone } from "../services/party-contacts.js";
import { Purchase } from "../models/purchase.js";
import { SupplierLedgerEntry } from "../models/supplier-ledger-entry.js";

export const suppliersRouter = Router();
suppliersRouter.use(authenticate);

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function objectId(value: string | undefined) {
  if (!value || !/^[a-f\d]{24}$/i.test(value)) throw new HttpError(400, "invalid_identifier");
  return new Types.ObjectId(value);
}

function supplierDto(supplier: HydratedDocument<SupplierRecord>) {
  return supplierResponseSchema.parse({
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
  });
}

function isDuplicateKey(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);
}

suppliersRouter.get(
  "/suppliers",
  requirePermission("suppliers:read"),
  async (request, response) => {
    const query = partyListQuerySchema.parse(request.query);
    const filter: Record<string, unknown> = { status: query.status };
    if (query.search) {
      const search = new RegExp(escapeRegex(query.search), "i");
      filter.$or = [
        { "name.en": search },
        { "name.ar": search },
        { "companyName.en": search },
        { "companyName.ar": search },
        { contactName: search },
        { phone: search },
        { email: search },
        { companyRegistrationNumber: search },
      ];
    }
    const [suppliers, total] = await Promise.all([
      Supplier.find(filter)
        .sort({ "name.en": 1, _id: 1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      Supplier.countDocuments(filter),
    ]);
    response.json(supplierPageResponseSchema.parse({
      items: suppliers.map(supplierDto),
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    }));
  },
);

suppliersRouter.post(
  "/suppliers",
  requirePermission("suppliers:write"),
  async (request, response) => {
    const input = supplierInputSchema.parse(request.body);
    const contact = contactIndexValues(input.phone, input.email);
    if (Object.keys(contact).length > 0 && await Supplier.exists({ $or: Object.entries(contact).map(([key, value]) => ({ [key]: value })) })) {
      throw new HttpError(409, "duplicate_contact");
    }
    const supplier = new Supplier({
      ...input,
      companyName: input.companyName ?? undefined,
      contactName: input.contactName?.trim() || undefined,
      phone: input.phone?.trim() || undefined,
      email: normalizeEmail(input.email),
      address: input.address?.trim() || undefined,
      companyRegistrationNumber: input.companyRegistrationNumber?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      ...contact,
    });
    try {
      await supplier.save();
    } catch (error) {
      if (isDuplicateKey(error)) throw new HttpError(409, "duplicate_contact");
      throw error;
    }
    response.status(201).json(supplierDto(supplier));
  },
);

suppliersRouter.get(
  "/suppliers/:id",
  requirePermission("suppliers:read"),
  async (request, response) => {
    const id = objectId(request.params.id);
    const query = partyHistoryQuerySchema.parse(request.query);
    const supplier = await Supplier.findById(id);
    if (!supplier) throw new HttpError(404, "supplier_not_found");

    const [transactions, total, purchaseTotals, paymentTotals] = await Promise.all([
      SupplierLedgerEntry.find({ supplierId: id })
        .sort({ date: -1, _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      SupplierLedgerEntry.countDocuments({ supplierId: id }),
      Purchase.aggregate([
        { $match: { supplierId: id } },
        {
          $group: {
            _id: "$currency",
            purchaseCents: { $sum: "$totalCents" },
          },
        },
      ]),
      SupplierLedgerEntry.aggregate([
        { $match: { supplierId: id, type: "payment" } },
        {
          $group: {
            _id: "$currency",
            paidCents: { $sum: "$amountCents" },
          },
        },
      ]),
    ]);
    const totalsByCurrency = new Map<string, { purchaseCents: number; paidCents: number }>();
    for (const total of purchaseTotals) {
      totalsByCurrency.set(total._id, { purchaseCents: total.purchaseCents, paidCents: 0 });
    }
    for (const total of paymentTotals) {
      const current = totalsByCurrency.get(total._id) ?? { purchaseCents: 0, paidCents: 0 };
      current.paidCents = total.paidCents;
      totalsByCurrency.set(total._id, current);
    }
    response.json(supplierDetailResponseSchema.parse({
      supplier: supplierDto(supplier),
      transactions: {
        items: transactions.map((transaction) => ({
          id: transaction._id.toString(),
          date: transaction.date.toISOString(),
          type: transaction.type,
          reference: transaction.reference,
          description: transaction.description,
          amount: fromMinorUnits(transaction.amountCents),
          outstandingBalance: fromMinorUnits(transaction.outstandingBalanceCents),
          currency: transaction.currency,
        })),
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      },
      financialSummary: {
        transactionCount: total,
        totalsByCurrency: [...totalsByCurrency].map(([currency, value]) => ({
          currency,
          purchaseTotal: fromMinorUnits(value.purchaseCents),
          paidTotal: fromMinorUnits(value.paidCents),
          outstandingBalance: fromMinorUnits(Math.max(0, value.purchaseCents - value.paidCents)),
        })),
      },
    }));
  },
);

suppliersRouter.patch(
  "/suppliers/:id",
  requirePermission("suppliers:write"),
  async (request, response) => {
    const id = objectId(request.params.id);
    const input = supplierUpdateSchema.parse(request.body);
    if (Object.keys(input).length === 0) throw new HttpError(400, "empty_update");

    const supplier = await Supplier.findById(id);
    if (!supplier) throw new HttpError(404, "supplier_not_found");
    const contact = contactIndexValues(
      Object.hasOwn(input, "phone") ? input.phone : undefined,
      Object.hasOwn(input, "email") ? input.email : undefined,
    );
    const duplicateConditions = [
      ...(contact.normalizedPhone ? [{ normalizedPhone: contact.normalizedPhone }] : []),
      ...(contact.normalizedEmail ? [{ normalizedEmail: contact.normalizedEmail }] : []),
    ];
    if (duplicateConditions.length > 0 && await Supplier.exists({ _id: { $ne: id }, $or: duplicateConditions })) {
      throw new HttpError(409, "duplicate_contact");
    }

    if (input.name) supplier.name = input.name;
    if (Object.hasOwn(input, "companyName")) supplier.companyName = input.companyName ?? undefined;
    if (Object.hasOwn(input, "contactName")) supplier.contactName = input.contactName?.trim() || undefined;
    if (Object.hasOwn(input, "phone")) {
      supplier.phone = input.phone?.trim() || undefined;
      supplier.normalizedPhone = normalizePhone(input.phone);
    }
    if (Object.hasOwn(input, "email")) {
      supplier.email = normalizeEmail(input.email);
      supplier.normalizedEmail = normalizeEmail(input.email);
    }
    if (Object.hasOwn(input, "address")) supplier.address = input.address?.trim() || undefined;
    if (Object.hasOwn(input, "companyRegistrationNumber")) {
      supplier.companyRegistrationNumber = input.companyRegistrationNumber?.trim() || undefined;
    }
    if (Object.hasOwn(input, "notes")) supplier.notes = input.notes?.trim() || undefined;

    try {
      await supplier.save();
    } catch (error) {
      if (isDuplicateKey(error)) throw new HttpError(409, "duplicate_contact");
      throw error;
    }
    response.json(supplierDto(supplier));
  },
);

suppliersRouter.delete(
  "/suppliers/:id",
  requirePermission("suppliers:write"),
  async (request: Request<{ id: string }>, response: Response) => {
    const supplier = await Supplier.findByIdAndUpdate(
      objectId(request.params.id),
      { $set: { status: "archived" } },
      { new: true },
    );
    if (!supplier) throw new HttpError(404, "supplier_not_found");
    response.status(204).end();
  },
);
