import { createInterface } from "node:readline/promises";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { permissionSchema, userInputSchema } from "@apex-pos/shared/auth";
import { getJwtSecret, getMongoUri } from "../config/env.js";
import { User } from "../models/user.js";
import { hashPassword } from "../security/password.js";

function promptHidden(label: string) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("Run administrator setup in an interactive terminal.");
  }

  return new Promise<string>((resolve, reject) => {
    let value = "";
    const cleanup = () => {
      process.stdin.removeListener("data", onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
    };
    const onData = (key: string) => {
      if (key === "\u0003") {
        cleanup();
        reject(new Error("Administrator setup cancelled."));
        return;
      }
      if (key === "\r" || key === "\n") {
        cleanup();
        process.stdout.write("\n");
        resolve(value);
        return;
      }
      if (key === "\u0008" || key === "\u007f") {
        value = value.slice(0, -1);
        return;
      }
      value += key;
    };

    process.stdout.write(label);
    process.stdin.setEncoding("utf8");
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("data", onData);
  });
}

async function setupInitialAdmin() {
  const mongoUri = getMongoUri();
  if (!mongoUri) throw new Error("Set a valid MONGODB_URI in apps/api/.env first.");
  if (!getJwtSecret()) throw new Error("Set a private JWT_SECRET of at least 32 characters first.");

  const prompts = createInterface({ input: process.stdin, output: process.stdout });
  const email = (await prompts.question("Administrator email: ")).trim().toLowerCase();
  const displayName = (await prompts.question("Administrator name: ")).trim();
  prompts.close();

  const password = await promptHidden("Administrator password (12+ characters): ");
  const confirmation = await promptHidden("Confirm password: ");
  if (password.length < 12) throw new Error("Administrator password must contain at least 12 characters.");
  if (password !== confirmation) throw new Error("The password confirmation did not match.");
  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Administrator password exceeds the supported 72-byte limit.");
  }
  const input = userInputSchema.parse({
    email,
    displayName,
    password,
    role: "admin",
    permissions: [...permissionSchema.options],
    active: true,
  });

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000, autoIndex: true });
  await User.init();
  if (await User.exists({ $or: [{ role: "admin" }, { permissions: "users:manage" }] })) {
    throw new Error("An administrator already exists; setup cannot create another bootstrap account.");
  }

  await new User({
    email: input.email,
    displayName: input.displayName,
    passwordHash: await hashPassword(input.password),
    role: input.role,
    permissions: input.permissions,
    active: input.active,
    isBootstrapAdmin: true,
  }).save();
  console.info("Initial administrator created. Credentials were not displayed.");
}

try {
  await setupInitialAdmin();
} catch (error) {
  if (error instanceof ZodError) {
    const invalidFields = [...new Set(error.issues.map((issue) => issue.path.join(".")))];
    console.error(`Invalid administrator fields: ${invalidFields.join(", ")}`);
  } else if (error instanceof Error && error.message.startsWith("Set ")) {
    console.error(error.message);
  } else if (error instanceof Error && error.message.includes("already exists")) {
    console.error(error.message);
  } else if (error instanceof Error && error.message.includes("must contain")) {
    console.error(error.message);
  } else if (error instanceof Error && error.message.includes("did not match")) {
    console.error(error.message);
  } else if (error instanceof Error && error.message.includes("required")) {
    console.error(error.message);
  } else if (error instanceof Error && error.message.includes("cancelled")) {
    console.error(error.message);
  } else if (error instanceof Error && error.message.includes("interactive terminal")) {
    console.error(error.message);
  } else if (error instanceof Error && error.message.includes("72-byte")) {
    console.error(error.message);
  } else {
    const code = error && typeof error === "object" && "code" in error
      ? String(error.code)
      : undefined;
    console.error(code === "11000"
      ? "An administrator already exists or the email is already in use."
      : "Administrator setup failed. Database error details were omitted.");
  }
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
