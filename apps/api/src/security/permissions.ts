import { permissionSchema, type Permission, type Role } from "@apex-pos/shared/auth";

export const allPermissions: Permission[] = [...permissionSchema.options];

export function effectivePermissions(role: Role | "staff", permissions: Permission[]) {
  return role === "owner" || role === "admin" ? [...allPermissions] : permissions;
}

export function normalizedPermissions(role: Role | "staff", permissions: Permission[]) {
  return role === "owner" || role === "admin"
    ? [...allPermissions]
    : [...new Set(permissions)];
}

export function isOwnerProtected(actorRole: Role | "staff", targetRole: Role | "staff") {
  return targetRole === "owner" && actorRole !== "owner";
}
