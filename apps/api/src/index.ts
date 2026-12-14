import { app } from "./app.js";
import { keepDatabaseConnected } from "./config/database.js";
import { env, getJwtSecret } from "./config/env.js";
import mongoose from "mongoose";

let stopping = false;
const server = app.listen(env.PORT, () => {
  console.info(`APEX POS API listening on port ${env.PORT}`);
  if (!getJwtSecret()) {
    console.error("JWT_SECRET is missing or invalid; authentication is not ready.");
  }
  void keepDatabaseConnected(() => stopping);
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`API port ${env.PORT} is already in use.`);
  } else {
    console.error("API listener failed", error.code ?? "unknown_error");
  }
  process.exitCode = 1;
});

mongoose.connection.on("disconnected", () => {
  console.warn("MongoDB disconnected; health endpoint will report the API as unready.");
});

mongoose.connection.on("error", () => {
  console.error("MongoDB emitted a connection error; connection details were omitted.");
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    stopping = true;
    server.close(() => {
      void mongoose.disconnect().finally(() => process.exit(0));
    });
  });
}
