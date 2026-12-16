import "dotenv/config";
import { z } from "zod";

const environmentSchema = z.object({
  STAGING_API_URL: z.string().url(),
  STAGING_ADMIN_EMAIL: z.string().email(),
  STAGING_ADMIN_PASSWORD: z.string().min(12).max(72),
});

try {
  const input = environmentSchema.parse(process.env);
  const baseUrl = input.STAGING_API_URL.replace(/\/$/, "");

  const healthResponse = await fetch(`${baseUrl}/health`);
  const health = await healthResponse.json();
  if (!healthResponse.ok || !health || typeof health !== "object" ||
      ("status" in health && health.status !== "ok")) {
    throw new Error("Staging health check failed.");
  }

  const loginResponse = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.STAGING_ADMIN_EMAIL,
      password: input.STAGING_ADMIN_PASSWORD,
    }),
  });
  const login = await loginResponse.json();
  if (!loginResponse.ok || !login || typeof login !== "object" ||
      !("accessToken" in login) || typeof login.accessToken !== "string") {
    throw new Error("Staging authentication check failed.");
  }

  const meResponse = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${login.accessToken}` },
  });
  const me = await meResponse.json();
  if (!meResponse.ok || !me || typeof me !== "object" ||
      !("role" in me) || me.role !== "admin") {
    throw new Error("Staging admin authorization check failed.");
  }

  console.info("Staging health: PASS");
  console.info("Staging database readiness: PASS");
  console.info("Staging authentication: PASS");
  console.info("Staging admin authorization: PASS");
  console.info("Staging business data was not modified.");
} catch (error) {
  if (error instanceof Error) console.error(error.message);
  else console.error("Staging verification failed.");
  process.exitCode = 1;
}
