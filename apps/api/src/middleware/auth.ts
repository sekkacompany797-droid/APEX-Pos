import type { NextFunction, Request, Response } from "express";
import { getJwtSecret } from "../config/env.js";
import { User } from "../models/user.js";
import { verifyAccessToken } from "../security/tokens.js";
import type { Permission, Role } from "@apex-pos/shared/auth";
import { effectivePermissions } from "../security/permissions.js";
import { tenantContext } from "../security/tenant-context.js";

declare global {
  namespace Express {
    interface Request {
      principal?: {
        id: string;
        email: string;
        displayName: string;
        role: Role | "staff";
        businessId?: string | null;
        permissions: Permission[];
      };
    }
  }
}

export async function authenticate(request: Request, response: Response, next: NextFunction) {
  const authorization = request.header("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const secret = getJwtSecret();

  if (!secret) {
    response.status(503).json({ error: { code: "authentication_not_configured" } });
    return;
  }
  if (!token) {
    response.status(401).json({ error: { code: "authentication_required" } });
    return;
  }

  const principal = verifyAccessToken(token, secret);
  if (!principal) {
    response.status(401).json({ error: { code: "invalid_access_token" } });
    return;
  }

  const user = await User.findById(principal.id).select(
    "email displayName role permissions active tokenVersion businessId",
  );
  if (!user || !user.active || user.tokenVersion !== principal.tokenVersion) {
    response.status(401).json({ error: { code: "invalid_access_token" } });
    return;
  }

  request.principal = {
    id: user._id.toString(),
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    permissions: effectivePermissions(user.role, user.permissions),
    businessId: user.businessId?.toString() ?? principal.businessId,
  };
  tenantContext.run({
    businessId: user.businessId?.toString() ?? principal.businessId,
  }, () => next());
}

export function requirePermission(permission: Permission) {
  return (request: Request, response: Response, next: NextFunction) => {
    if (!request.principal?.permissions.includes(permission)) {
      response.status(403).json({ error: { code: "permission_denied" } });
      return;
    }
    next();
  };
}

export function tenantFilter(request: Request): { businessId: string } | { businessId: null } {
  return request.principal?.businessId
    ? { businessId: request.principal.businessId }
    : { businessId: null };
}
