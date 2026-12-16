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

export const roleSchema = z.enum([
  "staff",
  "owner",
  "admin",
  "manager",
  "cashier",
  "inventory_manager",
]);

export const businessRegistrationSchema = z.object({
  businessName: z.string().trim().min(2).max(160),
  businessType: z.string().trim().max(120).optional(),
  businessEmail: z.string().trim().email().toLowerCase().max(254),
  businessPhone: z.string().trim().max(40).optional(),
  country: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(120),
  businessAddress: z.string().trim().max(300).optional(),
  currency: z.string().trim().regex(/^[A-Z]{3}$/).default("EGP"),
  timeZone: z.string().trim().max(120).default("UTC"),
  ownerName: z.string().trim().min(2).max(120),
  ownerEmail: z.string().trim().email().toLowerCase().max(254),
  password: z.string().min(12).max(72),
  confirmPassword: z.string().min(12).max(72),
  ownerPhone: z.string().trim().max(40).optional(),
  acceptTerms: z.literal(true),
}).refine((value) => value.password === value.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(72),
  newPassword: z.string().min(12).max(72),
  confirmPassword: z.string().min(12).max(72),
}).refine((value) => value.newPassword === value.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

export const userInputSchema = z.object({
  email: z.string().trim().email().toLowerCase().max(254),
  displayName: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional(),
  password: z.string().min(12).max(72),
  role: z.enum(["staff", "owner", "admin", "manager", "cashier", "inventory_manager"]).default("staff"),
  permissions: z.array(permissionSchema).default(["inventory:read"]),
  active: z.boolean().default(true),
});

export const userUpdateSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  password: z.string().min(12).max(72).optional(),
  role: z.enum(["admin", "manager", "cashier", "inventory_manager"]).optional(),
  permissions: z.array(permissionSchema).optional(),
  active: z.boolean().optional(),
});

export const userListQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  role: z.enum(["owner", "admin", "manager", "cashier", "inventory_manager", "staff"]).optional(),
  status: z.enum(["active", "inactive"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const authUserSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i),
  email: z.string().email(),
  displayName: z.string(),
  role: roleSchema,
  businessId: z.string().regex(/^[a-f\d]{24}$/i).nullable().optional(),
  phone: z.string().optional(),
  lastLoginAt: z.string().datetime().nullable().optional(),
  permissions: z.array(permissionSchema),
  active: z.boolean(),
});

export const authSessionSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1).optional(),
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
export type Role = z.infer<typeof roleSchema>;
export type LoginInput = z.infer<typeof loginInputSchema>;
export type BusinessRegistrationInput = z.infer<typeof businessRegistrationSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UserInput = z.infer<typeof userInputSchema>;
export type UserUpdate = z.infer<typeof userUpdateSchema>;
export type UserListQuery = z.infer<typeof userListQuerySchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type AuthSession = z.infer<typeof authSessionSchema>;
