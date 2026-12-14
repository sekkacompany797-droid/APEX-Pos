import jwt, { type JwtPayload } from "jsonwebtoken";
import { permissionSchema, type AuthUser, type Permission } from "@apex-pos/shared/auth";

const tokenIssuer = "apex-pos-api";
const tokenAudience = "apex-pos-client";
export const accessTokenLifetimeSeconds = 15 * 60;

export interface TokenPrincipal {
  id: string;
  email: string;
  displayName: string;
  role: "admin" | "staff";
  permissions: Permission[];
  tokenVersion: number;
}

export function issueAccessToken(user: AuthUser, secret: string, tokenVersion: number) {
  return jwt.sign(
    {
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      permissions: user.permissions,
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
    (payload.role !== "admin" && payload.role !== "staff") ||
    typeof payload.tokenVersion !== "number" ||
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
  };
}
