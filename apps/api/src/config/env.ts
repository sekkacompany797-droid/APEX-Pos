import "dotenv/config";
import { z } from "zod";

const optionalEnvironmentValue = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().optional(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  MONGODB_URI: optionalEnvironmentValue,
  JWT_SECRET: optionalEnvironmentValue,
  BROWSER_USE_API_KEY: optionalEnvironmentValue,
  STAGING_DATABASE_NAME: optionalEnvironmentValue,
  STAGING_MONGODB_HOST: optionalEnvironmentValue,
  STAGING_ADMIN_EMAIL: optionalEnvironmentValue,
  STAGING_ADMIN_PASSWORD: optionalEnvironmentValue,
  SALES_CURRENCY: z.string().trim().regex(/^[A-Z]{3}$/).default("EGP"),
  SALES_TAX_RATE_BPS: z.coerce.number().int().min(0).max(10_000).default(0),
});

const parsedEnv = envSchema.safeParse(process.env);
if (!parsedEnv.success) {
  const invalidVariables = [...new Set(parsedEnv.error.issues.map((issue) => issue.path.join(".")))];
  throw new Error(`Invalid API environment configuration: ${invalidVariables.join(", ")}`);
}

export const env = parsedEnv.data;

export function getMongoUri() {
  const uri = env.MONGODB_URI;
  if (!uri || !/^mongodb(?:\+srv)?:\/\//i.test(uri)) return null;

  try {
    const parsed = new URL(uri);
    return parsed.hostname ? uri : null;
  } catch {
    return null;
  }
}

export function getJwtSecret() {
  const secret = env.JWT_SECRET;
  if (
    !secret ||
    Buffer.byteLength(secret, "utf8") < 32 ||
    /^(replace|your|change[-_])/i.test(secret)
  ) {
    return null;
  }
  return secret;
}
