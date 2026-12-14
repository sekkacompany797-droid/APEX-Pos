import { permissionSchema, type Permission } from "@apex-pos/shared/auth";

export const allPermissions: Permission[] = [...permissionSchema.options];

export function effectivePermissions(role: "admin" | "staff", permissions: Permission[]) {
  return role === "admin" ? [...allPermissions] : permissions;
}

export function normalizedPermissions(role: "admin" | "staff", permissions: Permission[]) {
  return role === "admin"
    ? [...allPermissions]
    : [...new Set(permissions)];
}
