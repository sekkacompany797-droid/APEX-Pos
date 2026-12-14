import { z } from "zod";

export const healthResponseSchema = z.object({
  status: z.enum(["ok", "unavailable"]),
  database: z.enum(["connected", "connecting", "disconnected", "not_configured"]),
  authentication: z.enum(["ready", "not_configured"]),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
