import jwt, { type JwtPayload } from "jsonwebtoken";
import { permissionSchema, type AuthUser, type Permission, type Role } from "@apex-pos/shared/auth";

const tokenIssuer = "apex-pos-api";
const tokenAudience = "apex-pos-client";
export const accessTokenLifetimeSeconds = 8 * 60 * 60;

export interface TokenPrincipal {
  id: string;
  email: string;
  displayName: string;
  role: Role | "staff";
  permissions: Permission[];
  tokenVersion: number;
  businessId: string | null;
}

export function issueAccessToken(user: AuthUser, secret: string, tokenVersion: number) {
  return jwt.sign(
    {
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      permissions: user.permissions,
      businessId: user.businessId ?? null,
      tokenVersion,
    },
    secret,
    {
      algorithm: "HS256",
      subject: user.id,
      issuer: tokenIssuer,
      audience: tokenAudience,
      expiresIn: accessTokenLifetimeSeconds,
    },
  );
}

export function verifyAccessToken(token: string, secret: string): TokenPrincipal | null {
  let payload: string | JwtPayload;
  try {
    payload = jwt.verify(token, secret, {
      algorithms: ["HS256"],
      issuer: tokenIssuer,
      audience: tokenAudience,
    });
  } catch {
    return null;
  }

  if (
    typeof payload === "string" ||
    typeof payload.sub !== "string" ||
    !/^[a-f\d]{24}$/i.test(payload.sub) ||
    typeof payload.exp !== "number" ||
    typeof payload.email !== "string" ||
    typeof payload.displayName !== "string" ||
    !["owner", "admin", "manager", "cashier", "inventory_manager", "staff"].includes(String(payload.role)) ||
    typeof payload.tokenVersion !== "number" ||
    (payload.businessId !== undefined && payload.businessId !== null && typeof payload.businessId !== "string") ||
    !Number.isInteger(payload.tokenVersion) ||
    payload.tokenVersion < 0 ||
    !Array.isArray(payload.permissions)
  ) {
    return null;
  }

  const permissions: Permission[] = [];
  for (const value of payload.permissions) {
    const result = permissionSchema.safeParse(value);
    if (!result.success) return null;
    permissions.push(result.data);
  }

  return {
    id: payload.sub,
    email: payload.email,
    displayName: payload.displayName,
    role: payload.role,
    permissions,
    tokenVersion: payload.tokenVersion,
    businessId: typeof payload.businessId === "string" && /^[a-f\d]{24}$/i.test(payload.businessId)
      ? payload.businessId
      : null,
  };
}
