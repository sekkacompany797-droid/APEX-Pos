import mongoose from "mongoose";
import { getMongoUri } from "./env.js";

export type DatabaseReadiness = "connected" | "connecting" | "disconnected" | "not_configured";

export function getDatabaseReadiness(): DatabaseReadiness {
  if (!getMongoUri()) return "not_configured";
  if (mongoose.connection.readyState === 1) return "connected";
  if (mongoose.connection.readyState === 2) return "connecting";
  return "disconnected";
}

export async function connectToDatabase() {
  const uri = getMongoUri();
  if (!uri) throw new Error("MONGODB_URI is missing or invalid");

  mongoose.set("bufferCommands", false);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    autoIndex: true,
  });
}

export async function keepDatabaseConnected(isStopping: () => boolean) {
  if (!getMongoUri()) {
    console.error("MongoDB is not configured. Set a valid MONGODB_URI to enable API operations.");
    return;
  }

  let delayMs = 1000;
  while (!isStopping()) {
    try {
      if (mongoose.connection.readyState !== 1) await connectToDatabase();
      if (mongoose.connection.readyState === 1) {
        console.info("APEX POS MongoDB connection is ready");
        return;
      }
    } catch {
      console.error("MongoDB connection failed; API remains unready and will retry.");
    }

    await new Promise((resolve) => setTimeout(resolve, delayMs));
    delayMs = Math.min(delayMs * 2, 30000);
  }
}
