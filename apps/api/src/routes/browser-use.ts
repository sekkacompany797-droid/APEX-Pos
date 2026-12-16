import { Router } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { z } from "zod";
import { env } from "../config/env.js";
import { authenticate } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { BrowserUseExecutionService } from "../services/browser-use.js";

export const browserUseRouter = Router();

const executeSchema = z.object({
  task: z.string().trim().min(1).max(2000),
});

const idempotencyKeySchema = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
);

const browserUseLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (request) =>
    request.principal?.id ??
    (request.ip ? ipKeyGenerator(request.ip) : "unknown"),
  handler: (_request, response) => {
    response.status(429).json({ error: { code: "browser_use_rate_limited" } });
  },
});

const executionService = new BrowserUseExecutionService(env.BROWSER_USE_API_KEY);

browserUseRouter.post(
  "/admin/browser-use/runs",
  authenticate,
  (request, _response, next) => {
    if (request.principal?.role !== "admin") {
      throw new HttpError(403, "admin_only");
    }
    next();
  },
  browserUseLimiter,
  async (request, response) => {
    const idempotencyKey = idempotencyKeySchema.parse(request.header("Idempotency-Key"));
    const input = executeSchema.parse(request.body);
    const result = await executionService.execute(
      request.principal!.id,
      idempotencyKey,
      input.task,
    );
    response.status(201).json({
      runId: result.runId,
      status: result.status,
      result: result.result,
      output: result.output,
      totalCostUsd: result.totalCostUsd,
    });
  },
);
