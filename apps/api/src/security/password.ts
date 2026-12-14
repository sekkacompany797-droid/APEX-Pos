import bcrypt from "bcrypt";
import { HttpError } from "../middleware/errors.js";

const bcryptRounds = 12;

function assertSupportedPasswordLength(password: string) {
  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new HttpError(400, "password_too_long");
  }
}

export async function hashPassword(password: string) {
  assertSupportedPasswordLength(password);
  return bcrypt.hash(password, bcryptRounds);
}

export async function verifyPassword(password: string, passwordHash: string) {
  assertSupportedPasswordLength(password);
  return bcrypt.compare(password, passwordHash);
}
