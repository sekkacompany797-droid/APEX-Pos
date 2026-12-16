import { tenantPlugin } from "./security/tenant-context.js";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { healthResponseSchema } from "@apex-pos/shared/validation";
import { env, getJwtSecret } from "./config/env.js";
import { catalogRouter } from "./routes/catalog.js";
import { inventoryRouter } from "./routes/inventory.js";
import { errorHandler } from "./middleware/errors.js";
import { requireDatabaseReady } from "./middleware/database-ready.js";
import { getDatabaseReadiness } from "./config/database.js";
import { authRouter } from "./routes/auth.js";
import { salesRouter } from "./routes/sales.js";
import { customersRouter } from "./routes/customers.js";
import { suppliersRouter } from "./routes/suppliers.js";
import { purchasesRouter } from "./routes/purchases.js";
import { businessRouter } from "./routes/business.js";
import { browserUseRouter } from "./routes/browser-use.js";

export const app = express();
if (env.TRUST_PROXY > 0) app.set("trust proxy", env.TRUST_PROXY);

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim()) }));
app.use(express.json());

app.get("/health", (_request, response) => {
  const database = getDatabaseReadiness();
  const authentication = getJwtSecret() ? "ready" : "not_configured";
  const status = database === "connected" && authentication === "ready" ? "ok" : "unavailable";
  response.status(status === "ok" ? 200 : 503).json(
    healthResponseSchema.parse({ status, database, authentication }),
  );
});

app.use("/api/v1", requireDatabaseReady);
app.use("/api/v1", authRouter);
app.use("/api/v1", catalogRouter);
app.use("/api/v1", inventoryRouter);
app.use("/api/v1", salesRouter);
app.use("/api/v1", customersRouter);
app.use("/api/v1", suppliersRouter);
app.use("/api/v1", purchasesRouter);
app.use("/api/v1", businessRouter);
app.use("/api/v1", browserUseRouter);
app.use(errorHandler);
