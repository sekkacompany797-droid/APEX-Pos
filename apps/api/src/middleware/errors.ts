import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import mongoose from "mongoose";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(code);
  }
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: "validation_failed",
        details: error.issues.map(({ message, path }) => ({ message, path })),
      },
    });
    return;
  }

  if (error instanceof HttpError) {
    response.status(error.status).json({
      error: { code: error.code, ...(error.details ? { details: error.details } : {}) },
    });
    return;
  }

  if (error instanceof mongoose.Error.CastError) {
    response.status(400).json({ error: { code: "invalid_identifier" } });
    return;
  }

  if (error && typeof error === "object" && "code" in error && error.code === 11000) {
    const keyPattern =
      "keyPattern" in error && typeof error.keyPattern === "object" && error.keyPattern !== null
        ? error.keyPattern
        : {};
    const code = "email" in keyPattern
      ? "duplicate_email"
      : "isBootstrapAdmin" in keyPattern
        ? "bootstrap_admin_exists"
        : "invoiceNumber" in keyPattern
          ? "duplicate_invoice_number"
          : "idempotencyKey" in keyPattern
            ? "duplicate_sale_submission"
            : "sku" in keyPattern || "barcode" in keyPattern
              ? "duplicate_sku_or_barcode"
              : "duplicate_record";
    response.status(409).json({ error: { code } });
    return;
  }

  if (error instanceof SyntaxError && "body" in error) {
    response.status(400).json({ error: { code: "invalid_json" } });
    return;
  }

  if (error && typeof error === "object" && "code" in error && error.code === 20) {
    response.status(503).json({ error: { code: "mongodb_replica_set_required" } });
    return;
  }

  if (
    error instanceof Error &&
    ["MongoNetworkError", "MongoServerSelectionError", "MongoTopologyClosedError"].includes(error.name)
  ) {
    response.status(503).json({ error: { code: "database_unavailable" } });
    return;
  }

  if (error && typeof error === "object") {
    const diagnostic: Record<string, unknown> = {
      name: error instanceof Error ? error.name : "UnknownError",
    };
    if ("code" in error && typeof error.code === "number") diagnostic.code = error.code;
    if ("codeName" in error && typeof error.codeName === "string") {
      diagnostic.codeName = error.codeName;
    }
    if ("errorLabels" in error && Array.isArray(error.errorLabels)) {
      diagnostic.errorLabels = error.errorLabels.filter((label): label is string => typeof label === "string");
    }
    console.error("Unhandled API error", diagnostic);
  } else {
    console.error("Unhandled API error", { name: "UnknownError" });
  }
  response.status(500).json({ error: { code: "internal_server_error" } });
};
