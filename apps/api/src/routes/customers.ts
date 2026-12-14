import { Router } from "express";
import mongoose, { Types, type HydratedDocument } from "mongoose";
import {
  customerDetailResponseSchema,
  customerInputSchema,
  customerPageResponseSchema,
  customerResponseSchema,
  customerSummarySchema,
  customerTransactionSchema,
  customerUpdateSchema,
  fromMinorUnits,
  paginatedResponseSchema,
  partyHistoryQuerySchema,
  partyListQuerySchema,
  customerPaymentInputSchema,
  toMinorUnits,
  type CustomerSummary,
} from "@apex-pos/shared";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { Customer, type CustomerRecord } from "../models/customer.js";
import { Invoice } from "../models/invoice.js";
import { Sale } from "../models/sale.js";
import { CustomerPayment } from "../models/customer-payment.js";
import { contactIndexValues, normalizeEmail, normalizePhone } from "../services/party-contacts.js";

export const customersRouter = Router();
customersRouter.use(authenticate);

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function objectId(value: string | undefined) {
  if (!value || !/^[a-f\d]{24}$/i.test(value)) throw new HttpError(400, "invalid_identifier");
  return new Types.ObjectId(value);
}

function customerDto(
  customer: HydratedDocument<CustomerRecord>,
  summary: CustomerSummary,
) {
  return customerResponseSchema.parse({
    id: customer._id.toString(),
    name: customer.name,
    type: customer.type,
    ...(customer.phone ? { phone: customer.phone } : {}),
    ...(customer.email ? { email: customer.email } : {}),
    ...(customer.address ? { address: customer.address } : {}),
    ...(customer.notes ? { notes: customer.notes } : {}),
    status: customer.status,
    summary,
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString(),
  });
}

async function summariesForCustomers(customerIds: Types.ObjectId[]) {
  const summaries = new Map<string, CustomerSummary>();
  if (customerIds.length === 0) return summaries;

  const rows = await Sale.aggregate<{
    _id: { customerId: Types.ObjectId; currency: string };
    transactionCount: number;
    purchaseCents: number;
    paidCents: number;
  }>([
    {
      $match: {
        customerId: { $in: customerIds },
        status: "completed",
      },
    },
    {
      $group: {
        _id: { customerId: "$customerId", currency: "$currency" },
        transactionCount: { $sum: 1 },
        purchaseCents: { $sum: "$totalCents" },
        paidCents: { $sum: { $sum: "$payments.amountCents" } },
      },
    },
  ]);

  for (const row of rows) {
    const customerKey = row._id.customerId.toString();
    const summary = summaries.get(customerKey) ?? { transactionCount: 0, totalsByCurrency: [] };
    const purchaseTotal = fromMinorUnits(row.purchaseCents);
    const paidTotal = fromMinorUnits(row.paidCents);
    summary.transactionCount += row.transactionCount;
    summary.totalsByCurrency.push({
      currency: row._id.currency,
      purchaseTotal,
      paidTotal,
      outstandingBalance: fromMinorUnits(Math.max(0, row.purchaseCents - row.paidCents)),
    });
    summaries.set(customerKey, customerSummarySchema.parse(summary));
  }

  for (const summary of summaries.values()) {
    summary.totalsByCurrency.sort((left, right) => left.currency.localeCompare(right.currency));
  }
  return summaries;
}

function hasDuplicateContact(phone?: string, email?: string) {
  const contact = contactIndexValues(phone, email);
  const conditions = [
    ...(contact.normalizedPhone ? [{ normalizedPhone: contact.normalizedPhone }] : []),
    ...(contact.normalizedEmail ? [{ normalizedEmail: contact.normalizedEmail }] : []),
  ];
  return conditions.length > 0
    ? Customer.exists({ $or: conditions })
    : Promise.resolve(null);
}

function isDuplicateKey(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);
}

customersRouter.get(
  "/customers",
  requirePermission("customers:read"),
  async (request, response) => {
    const query = partyListQuerySchema.parse(request.query);
    const filter: Record<string, unknown> = { status: query.status };
    if (query.search) {
      const search = new RegExp(escapeRegex(query.search), "i");
      filter.$or = [
        { "name.en": search },
        { "name.ar": search },
        { phone: search },
        { email: search },
      ];
    }
    const [customers, total] = await Promise.all([
      Customer.find(filter)
        .sort({ "name.en": 1, _id: 1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      Customer.countDocuments(filter),
    ]);
    const summaries = await summariesForCustomers(customers.map((customer) => customer._id));
    response.json(customerPageResponseSchema.parse({
      items: customers.map((customer) =>
        customerDto(customer, summaries.get(customer._id.toString()) ?? {
          transactionCount: 0,
          totalsByCurrency: [],
        }),
      ),
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    }));
  },
);

customersRouter.post(
  "/customers",
  requirePermission("customers:write"),
  async (request, response) => {
    const input = customerInputSchema.parse(request.body);
    if (await hasDuplicateContact(input.phone, input.email)) {
      throw new HttpError(409, "duplicate_contact");
    }
    const customer = new Customer({
      ...input,
      phone: input.phone?.trim() || undefined,
      email: normalizeEmail(input.email),
      address: input.address?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      ...contactIndexValues(input.phone, input.email),
    });
    try {
      await customer.save();
    } catch (error) {
      if (isDuplicateKey(error)) throw new HttpError(409, "duplicate_contact");
      throw error;
    }
    response.status(201).json(customerDto(customer, { transactionCount: 0, totalsByCurrency: [] }));
  },
);

customersRouter.get(
  "/customers/:id",
  requirePermission("customers:read"),
  async (request, response) => {
    const id = objectId(request.params.id);
    const query = partyHistoryQuerySchema.parse(request.query);
    const customer = await Customer.findById(id);
    if (!customer) throw new HttpError(404, "customer_not_found");

    const [sales, total, summaries] = await Promise.all([
      Sale.find({ customerId: id, status: "completed" })
        .sort({ createdAt: -1, _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      Sale.countDocuments({ customerId: id, status: "completed" }),
      summariesForCustomers([id]),
    ]);
    const invoices = await Invoice.find({ saleId: { $in: sales.map((sale) => sale._id) } });
    const invoiceBySaleId = new Map(invoices.map((invoice) => [invoice.saleId.toString(), invoice]));
    const saleIds = sales.map((sale) => sale._id);
    const [extraRows, refundRows] = await Promise.all([
      CustomerPayment.aggregate([
        { $match: { saleId: { $in: saleIds }, type: "payment" } },
        { $group: { _id: "$saleId", amountCents: { $sum: "$amountCents" } } },
      ]),
      CustomerPayment.aggregate([
        { $match: { saleId: { $in: saleIds }, type: "refund" } },
        { $group: { _id: "$saleId", amountCents: { $sum: "$amountCents" } } },
      ]),
    ]);
    const extraBySale = new Map(extraRows.map((row) => [row._id.toString(), row.amountCents]));
    const refundBySale = new Map(refundRows.map((row) => [row._id.toString(), row.amountCents]));
    const transactions = sales.map((sale) => {
      const invoice = invoiceBySaleId.get(sale._id.toString());
      if (!invoice) throw new HttpError(500, "invoice_record_missing");
      const originalPaidCents = sale.payments.reduce((sum, payment) => sum + payment.amountCents, 0);
      const paidCents = originalPaidCents + (extraBySale.get(sale._id.toString()) ?? 0);
      const refundCents = refundBySale.get(sale._id.toString()) ?? 0;
      const effectiveTotalCents = Math.max(0, sale.totalCents - refundCents);
      return customerTransactionSchema.parse({
        id: sale._id.toString(),
        invoiceNumber: invoice.invoiceNumber,
        issuedAt: invoice.issuedAt.toISOString(),
        total: fromMinorUnits(sale.totalCents),
        paid: fromMinorUnits(paidCents),
        outstandingBalance: fromMinorUnits(Math.max(0, effectiveTotalCents - paidCents)),
        currency: sale.currency,
        paymentMethod: sale.paymentMethod,
      });
    });
    const summary = summaries.get(id.toString()) ?? { transactionCount: 0, totalsByCurrency: [] };
    response.json(customerDetailResponseSchema.parse({
      customer: customerDto(customer, summary),
      transactions: {
        items: transactions,
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      },
    }));
  },
);

customersRouter.patch(
  "/customers/:id",
  requirePermission("customers:write"),
  async (request, response) => {
    const id = objectId(request.params.id);
    const input = customerUpdateSchema.parse(request.body);
    if (Object.keys(input).length === 0) throw new HttpError(400, "empty_update");

    const customer = await Customer.findById(id).select("+normalizedPhone +normalizedEmail");
    if (!customer) throw new HttpError(404, "customer_not_found");
    const updatedPhone = normalizePhone(input.phone);
    const updatedEmail = normalizeEmail(input.email);
    const phoneDuplicate = Object.hasOwn(input, "phone") &&
      updatedPhone &&
      updatedPhone !== customer.normalizedPhone
      ? await Customer.exists({ normalizedPhone: updatedPhone })
      : null;
    const emailDuplicate = Object.hasOwn(input, "email") &&
      updatedEmail &&
      updatedEmail !== customer.normalizedEmail
      ? await Customer.exists({ normalizedEmail: updatedEmail })
      : null;
    if (phoneDuplicate || emailDuplicate) {
      throw new HttpError(409, "duplicate_contact");
    }

    if (input.name) customer.name = input.name;
    if (Object.hasOwn(input, "type") && input.type) customer.type = input.type;
    if (Object.hasOwn(input, "phone")) {
      customer.phone = input.phone?.trim() || undefined;
      customer.normalizedPhone = normalizePhone(input.phone);
    }
    if (Object.hasOwn(input, "email")) {
      customer.email = normalizeEmail(input.email);
      customer.normalizedEmail = normalizeEmail(input.email);
    }
    if (Object.hasOwn(input, "address")) customer.address = input.address?.trim() || undefined;
    if (Object.hasOwn(input, "notes")) customer.notes = input.notes?.trim() || undefined;

    try {
      await customer.save();
    } catch (error) {
      if (isDuplicateKey(error)) throw new HttpError(409, "duplicate_contact");
      throw error;
    }
    const summaries = await summariesForCustomers([id]);
    response.json(customerDto(customer, summaries.get(id.toString()) ?? {
      transactionCount: 0,
      totalsByCurrency: [],
    }));
  },
);

customersRouter.delete(
  "/customers/:id",
  requirePermission("customers:write"),
  async (request, response) => {
    const customer = await Customer.findByIdAndUpdate(
      objectId(request.params.id),
      { $set: { status: "archived" } },
      { new: true },
    );
    if (!customer) throw new HttpError(404, "customer_not_found");
    response.status(204).end();
  },
);

customersRouter.post(
  "/customer-payments",
  requirePermission("customers:write"),
  async (request, response) => {
    const input = customerPaymentInputSchema.parse(request.body);
    const saleId = new Types.ObjectId(input.saleId);
    const actorId = new Types.ObjectId(request.principal!.id);
    const duplicate = await CustomerPayment.findOne({ actorId, idempotencyKey: input.idempotencyKey });
    if (duplicate) {
      response.json({ id: duplicate._id.toString(), amount: fromMinorUnits(duplicate.amountCents), outstandingBalance: 0 });
      return;
    }
    const amountCents = toMinorUnits(input.amount);
    const session = await mongoose.startSession();
    let resultId: Types.ObjectId | undefined;
    let outstandingCents = 0;
    try {
      await session.withTransaction(async () => {
        const sale = await Sale.findById(saleId).session(session);
        if (!sale || !sale.customerId) throw new HttpError(404, "customer_invoice_not_found");
        const invoice = await Invoice.findOne({ saleId }).session(session);
        if (!invoice) throw new HttpError(500, "invoice_record_missing");
        const extra = await CustomerPayment.aggregate([
          { $match: { saleId, type: "payment" } },
          { $group: { _id: null, total: { $sum: "$amountCents" } } },
        ]).session(session);
        const refunds = await CustomerPayment.aggregate([
          { $match: { saleId, type: "refund" } },
          { $group: { _id: null, total: { $sum: "$amountCents" } } },
        ]).session(session);
        const originalPaid = sale.payments.reduce((sum, payment) => sum + payment.amountCents, 0);
        const paidCents = originalPaid + (extra[0]?.total ?? 0);
        const effectiveBalanceCents = Math.max(0, sale.totalCents - (refunds[0]?.total ?? 0));
        outstandingCents = Math.max(0, effectiveBalanceCents - paidCents);
        if (amountCents > outstandingCents) throw new HttpError(422, "payment_exceeds_balance");
        const payment = await new CustomerPayment({
          customerId: sale.customerId,
          saleId,
          invoiceNumber: invoice.invoiceNumber,
          type: "payment",
          amountCents,
          currency: sale.currency,
          method: input.method,
          reference: input.reference,
          date: input.date ? new Date(`${input.date}T00:00:00.000Z`) : new Date(),
          actorId,
          idempotencyKey: input.idempotencyKey,
        }).save({ session });
        resultId = payment._id;
        outstandingCents = Math.max(0, outstandingCents - amountCents);
      });
    } finally {
      await session.endSession();
    }
    if (!resultId) throw new HttpError(409, "payment_transaction_failed");
    response.status(201).json({
      id: resultId.toString(),
      amount: fromMinorUnits(amountCents),
      outstandingBalance: fromMinorUnits(outstandingCents),
    });
  },
);

customersRouter.get(
  "/customers/:id/payments",
  requirePermission("customers:read"),
  async (request, response) => {
    const customerId = objectId(request.params.id);
    const payments = await CustomerPayment.find({ customerId }).sort({ date: -1, _id: -1 }).limit(500);
    const sales = await Sale.find({ customerId }).sort({ createdAt: -1 });
    const refundRows = await CustomerPayment.aggregate([
      { $match: { customerId, type: "refund" } },
      { $group: { _id: "$saleId", refunds: { $sum: "$amountCents" } } },
    ]);
    const extraPaymentRows = await CustomerPayment.aggregate([
      { $match: { customerId, type: "payment" } },
      { $group: { _id: "$saleId", payments: { $sum: "$amountCents" } } },
    ]);
    const refunds = new Map(refundRows.map((row) => [row._id.toString(), row.refunds]));
    const extras = new Map(extraPaymentRows.map((row) => [row._id.toString(), row.payments]));
    const statement = sales.map((sale) => {
      const originalPaid = sale.payments.reduce((sum, payment) => sum + payment.amountCents, 0);
      const refundCents = refunds.get(sale._id.toString()) ?? 0;
      const extraPaid = extras.get(sale._id.toString()) ?? 0;
      const outstanding = Math.max(0, sale.totalCents - refundCents - originalPaid - extraPaid);
      return {
        saleId: sale._id.toString(),
        invoiceNumber: sale.invoiceNumber,
        date: sale.createdAt.toISOString(),
        total: fromMinorUnits(sale.totalCents),
        paid: fromMinorUnits(originalPaid + extraPaid),
        refund: fromMinorUnits(refundCents),
        outstandingBalance: fromMinorUnits(outstanding),
        currency: sale.currency,
      };
    });
    response.json({
      items: payments.map((payment) => ({
        id: payment._id.toString(),
        saleId: payment.saleId.toString(),
        invoiceNumber: payment.invoiceNumber,
        type: payment.type,
        amount: fromMinorUnits(payment.amountCents),
        currency: payment.currency,
        method: payment.method,
        reference: payment.reference,
        date: payment.date.toISOString(),
      })),
      statement,
    });
  },
);
