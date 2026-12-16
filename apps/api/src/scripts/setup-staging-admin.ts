import "dotenv/config";
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { userInputSchema, permissionSchema } from "@apex-pos/shared/auth";
import { getMongoUri } from "../config/env.js";
import { User } from "../models/user.js";
import { hashPassword } from "../security/password.js";

const stagingEnvironmentSchema = z.object({
  NODE_ENV: z.literal("staging"),
  STAGING_DATABASE_NAME: z.string().trim().min(1).regex(/^[a-zA-Z0-9_-]+$/),
  STAGING_MONGODB_HOST: z.string().trim().min(1),
  STAGING_ADMIN_EMAIL: z.string().email(),
  STAGING_ADMIN_PASSWORD: z.string().min(12).max(72),
  MONGODB_URI: z.string().min(1),
});

try {
  const input = stagingEnvironmentSchema.parse(process.env);
  const uri = getMongoUri();
  if (!uri) throw new Error("MONGODB_URI is not a valid MongoDB connection URI.");

  const parsed = new URL(uri);
  const stagingDatabaseName = input.STAGING_DATABASE_NAME;
  const stagingMongoHost = input.STAGING_MONGODB_HOST;
  const databaseName = decodeURIComponent(
    parsed.pathname.replace(/^\/+/, "").split("?")[0] ?? "",
  );
  if (databaseName !== stagingDatabaseName) {
    throw new Error("Staging database name mismatch.");
  }
  if (databaseName === "taskora" || databaseName === "production") {
    throw new Error("Production database name is prohibited for staging.");
  }
  if (parsed.hostname !== stagingMongoHost) {
    throw new Error("Staging MongoDB host mismatch.");
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, autoIndex: true });
  await User.init();

  if (await User.exists({ $or: [{ role: "admin" }, { permissions: "users:manage" }] })) {
    throw new Error("A staging administrator already exists; no account was changed.");
  }

  const passwordHash = await hashPassword(input.STAGING_ADMIN_PASSWORD);
  const adminInput = userInputSchema.parse({
    email: input.STAGING_ADMIN_EMAIL.trim().toLowerCase(),
    displayName: "Staging Browser Use Admin",
    password: input.STAGING_ADMIN_PASSWORD,
    role: "admin",
    permissions: [...permissionSchema.options],
    active: true,
  });

  await new User({
    email: adminInput.email,
    displayName: adminInput.displayName,
    passwordHash,
    role: "admin",
    permissions: adminInput.permissions,
    active: true,
    isBootstrapAdmin: true,
  }).save();

  const isolationFingerprint = createHash("sha256")
    .update(`${parsed.hostname}/${databaseName}`)
    .digest("hex")
    .slice(0, 16);
  console.info("Staging administrator created.");
  console.info(`Isolation fingerprint: ${isolationFingerprint}`);
} catch (error) {
  if (error instanceof mongoose.Error) {
    console.error("Staging database connection failed.");
  } else if (error instanceof Error) {
    console.error(error.message);
  } else {
    console.error("Staging administrator setup failed.");
  }
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
