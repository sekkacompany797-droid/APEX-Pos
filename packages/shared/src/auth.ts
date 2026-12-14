import { z } from "zod";

export const permissionSchema = z.enum([
  "inventory:read",
  "inventory:write",
  "inventory:manage",
  "sales:read",
  "sales:write",
  "sales:discount",
  "sales:manage",
  "customers:read",
  "customers:write",
  "suppliers:read",
  "suppliers:write",
  "purchases:read",
  "purchases:write",
  "expenses:read",
  "expenses:write",
  "returns:read",
  "returns:write",
  "reports:read",
  "settings:read",
  "settings:write",
  "users:read",
  "users:manage",
]);

export const loginInputSchema = z.object({
  email: z.string().trim().email().toLowerCase().max(254),
  password: z.string().min(1).max(72),
});

export const userInputSchema = z.object({
  email: z.string().trim().email().toLowerCase().max(254),
  displayName: z.string().trim().min(2).max(120),
  password: z.string().min(12).max(72),
  role: z.enum(["admin", "staff"]).default("staff"),
  permissions: z.array(permissionSchema).default(["inventory:read"]),
  active: z.boolean().default(true),
});

export const userUpdateSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  password: z.string().min(12).max(72).optional(),
  role: z.enum(["admin", "staff"]).optional(),
  permissions: z.array(permissionSchema).optional(),
  active: z.boolean().optional(),
});

export const userListQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const authUserSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i),
  email: z.string().email(),
  displayName: z.string(),
  role: z.enum(["admin", "staff"]),
  permissions: z.array(permissionSchema),
  active: z.boolean(),
});

export const authSessionSchema = z.object({
  accessToken: z.string().min(1),
  tokenType: z.literal("Bearer"),
  expiresIn: z.number().int().positive(),
  user: authUserSchema,
});

export const paginatedUsersSchema = z.object({
  items: z.array(authUserSchema),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  pages: z.number().int().nonnegative(),
});

export type Permission = z.infer<typeof permissionSchema>;
export type LoginInput = z.infer<typeof loginInputSchema>;
export type UserInput = z.infer<typeof userInputSchema>;
export type UserUpdate = z.infer<typeof userUpdateSchema>;
export type UserListQuery = z.infer<typeof userListQuerySchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type AuthSession = z.infer<typeof authSessionSchema>;
