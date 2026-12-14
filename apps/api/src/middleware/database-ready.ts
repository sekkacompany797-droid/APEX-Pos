import type { NextFunction, Request, Response } from "express";
import { getDatabaseReadiness } from "../config/database.js";

export function requireDatabaseReady(_request: Request, response: Response, next: NextFunction) {
  const readiness = getDatabaseReadiness();
  if (readiness === "connected") {
    next();
    return;
  }

  response.status(503).json({
    error: {
      code: readiness === "not_configured" ? "database_not_configured" : "database_unavailable",
    },
  });
}
