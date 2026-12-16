import { randomBytes, createHash } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose, { Types } from "mongoose";
import { z } from "zod";
import {
  authSessionSchema,
  authUserSchema,
  loginInputSchema,
  paginatedUsersSchema,
  userInputSchema,
  userListQuerySchema,
  userUpdateSchema,
  businessRegistrationSchema,
  changePasswordSchema,
  type AuthUser,
} from "@apex-pos/shared/auth";
import { getJwtSecret } from "../config/env.js";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { User, type UserRecord } from "../models/user.js";
import { Business } from "../models/business.js";
import { AuditLog } from "../models/audit-log.js";
import { RefreshToken } from "../models/refresh-token.js";
import { hashPassword, verifyPassword } from "../security/password.js";
import { accessTokenLifetimeSeconds, issueAccessToken } from "../security/tokens.js";
import {
  allPermissions,
  effectivePermissions,
  normalizedPermissions,
  isOwnerProtected,
} from "../security/permissions.js";

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: { code: "login_rate_limited" } });
  },
});

const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: { code: "registration_rate_limited" } });
  },
});

function userDto(user: mongoose.HydratedDocument<UserRecord>): AuthUser {
  return authUserSchema.parse({
    id: user._id.toString(),
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    permissions: effectivePermissions(user.role, user.permissions),
    active: user.active,
    businessId: user.businessId?.toString() ?? undefined,
    phone: user.phone,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
  });
}

function objectId(value: string | undefined) {
  if (!value || !/^[a-f\d]{24}$/i.test(value)) throw new HttpError(400, "invalid_identifier");
  return new Types.ObjectId(value);
}

const dummyPasswordHash = await hashPassword(randomBytes(32).toString("base64"));

async function issueRefreshToken(
  user: mongoose.HydratedDocument<UserRecord>,
  businessId: string | null,
  familyId = randomBytes(16).toString("base64url"),
  replacedByTokenHash?: string,
) {
  const token = randomBytes(32).toString("base64url");
  await new RefreshToken({
    businessId: businessId ? new Types.ObjectId(businessId) : null,
    userId: user._id,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    familyId,
    ...(replacedByTokenHash ? { replacedByTokenHash } : {}),
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  }).save();
  return token;
}

authRouter.post("/auth/register-business", registrationLimiter, async (request, response) => {
  const input = businessRegistrationSchema.parse(request.body);
  const secret = getJwtSecret();
  if (!secret) throw new HttpError(503, "authentication_not_configured");

  const session = await mongoose.startSession();
  let registrationUser: mongoose.HydratedDocument<UserRecord> | undefined;
  let businessId: Types.ObjectId | undefined;

  try {
    await session.withTransaction(async () => {
      if (await Business.exists({ email: input.businessEmail }).session(session)) {
        throw new HttpError(409, "duplicate_business_email");
      }
      if (await User.exists({ email: input.ownerEmail }).session(session)) {
        throw new HttpError(409, "duplicate_owner_email");
      }

      const passwordHash = await hashPassword(input.password);
      const owner = await new User({
        email: input.ownerEmail,
        displayName: input.ownerName,
        passwordHash,
        phone: input.ownerPhone,
        role: "owner",
        permissions: [...allPermissions],
        active: true,
        isBootstrapAdmin: false,
        businessId: null,
        tokenVersion: 0,
      }).save({ session });

      const business = await new Business({
        name: input.businessName,
        businessType: input.businessType,
        email: input.businessEmail,
        phone: input.businessPhone,
        country: input.country,
        city: input.city,
        address: input.businessAddress,
        currency: input.currency,
        timeZone: input.timeZone,
        subscriptionStatus: "trial",
        ownerUserId: owner._id,
        active: true,
      }).save({ session });

      owner.businessId = business._id;
      await owner.save({ session });
      registrationUser = owner;
      businessId = business._id;
    });
  } finally {
    await session.endSession();
  }

  if (!registrationUser || !businessId) {
    throw new Error("Business registration transaction completed without a result");
  }

  const userResponse = userDto(registrationUser);
  const accessToken = issueAccessToken(userResponse, secret, registrationUser.tokenVersion);
  const refreshToken = await issueRefreshToken(registrationUser, businessId.toString());
  response.status(201).json({
    businessId: businessId.toString(),
    accessToken,
    tokenType: "Bearer",
    expiresIn: accessTokenLifetimeSeconds,
    refreshToken,
    user: userResponse,
  });
});

authRouter.post("/auth/login", loginLimiter, async (request, response) => {
  const input = loginInputSchema.parse(request.body);
  const secret = getJwtSecret();
  if (!secret) throw new HttpError(503, "authentication_not_configured");

  const user = await User.findOne({ email: input.email }).select("+passwordHash");
  const passwordMatches = await verifyPassword(
    input.password,
    user?.passwordHash ?? dummyPasswordHash,
  );
  if (!user || !passwordMatches || !user.active) {
    throw new HttpError(401, "invalid_credentials");
  }
  user.lastLoginAt = new Date();
  await user.save();

  const userResponse = userDto(user);
  const accessToken = issueAccessToken(userResponse, secret, user.tokenVersion);
  const refreshToken = await issueRefreshToken(user, user.businessId?.toString() ?? null);
  response.json(
    authSessionSchema.parse({
      accessToken,
      refreshToken,
      tokenType: "Bearer",
      expiresIn: accessTokenLifetimeSeconds,
      user: userResponse,
    }),
  );
});

authRouter.post("/auth/refresh", async (request, response) => {
  const input = z.object({ refreshToken: z.string().min(32).max(256) }).parse(request.body);
  const tokenHash = createHash("sha256").update(input.refreshToken).digest("hex");
  const record = await RefreshToken.findOne({ tokenHash });
  if (!record) throw new HttpError(401, "refresh_token_invalid");
  if (record.revokedAt || record.expiresAt <= new Date()) {
    await RefreshToken.updateMany(
      { familyId: record.familyId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date(), revokedReason: "reuse-detected" } },
    );
    throw new HttpError(401, "refresh_token_invalid");
  }

  const rotated = await RefreshToken.findOneAndUpdate(
    { _id: record._id, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
    { $set: { revokedAt: new Date() } },
  );
  if (!rotated) {
    await RefreshToken.updateMany(
      { familyId: record.familyId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date(), revokedReason: "reuse-detected" } },
    );
    throw new HttpError(401, "refresh_token_invalid");
  }

  const user = await User.findById(record.userId).select("+passwordHash");
  if (!user || !user.active) {
    await RefreshToken.updateMany(
      { familyId: record.familyId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date(), revokedReason: "reuse-detected" } },
    );
    throw new HttpError(401, "refresh_token_invalid");
  }

  const secret = getJwtSecret();
  if (!secret) throw new HttpError(503, "authentication_not_configured");
  const userResponse = userDto(user);
  const accessToken = issueAccessToken(userResponse, secret, user.tokenVersion);
  const refreshToken = await issueRefreshToken(
    user,
    record.businessId?.toString() ?? null,
    record.familyId,
    tokenHash,
  );
  response.json({
    accessToken,
    refreshToken,
    tokenType: "Bearer",
    expiresIn: accessTokenLifetimeSeconds,
  });
});

authRouter.post("/auth/logout", authenticate, async (request, response) => {
  await RefreshToken.updateMany(
    { userId: request.principal!.id, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date(), revokedReason: "logout" } },
  );
  response.status(204).end();
});

authRouter.get("/auth/me", authenticate, (request, response) => {
  const principal = request.principal!;
  response.json(
    authUserSchema.parse({
      id: principal.id,
      email: principal.email,
      displayName: principal.displayName,
      role: principal.role,
      permissions: principal.permissions,
      active: true,
    }),
  );
});

authRouter.post("/auth/change-password", authenticate, async (request, response) => {
  const input = changePasswordSchema.parse(request.body);
  const user = await User.findById(request.principal!.id).select("+passwordHash");
  if (!user || !user.active) throw new HttpError(401, "invalid_access_token");
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw new HttpError(401, "current_password_incorrect");
  }
  user.passwordHash = await hashPassword(input.newPassword);
  user.tokenVersion += 1;
  await user.save();
  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date(), revokedReason: "password-change" } },
  );
  response.status(204).end();
});

authRouter.get("/users", authenticate, requirePermission("users:read"), async (request, response) => {
  const query = userListQuerySchema.parse(request.query);
  const filter: Record<string, unknown> = {};
  if (query.role) filter.role = query.role;
  if (query.status) filter.active = query.status === "active";
  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const search = new RegExp(escaped, "i");
    filter.$or = [{ email: search }, { displayName: search }];
  }
  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit),
    User.countDocuments(filter),
  ]);
  response.json(
    paginatedUsersSchema.parse({
      items: users.map(userDto),
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    }),
  );
});

authRouter.get("/users/:id", authenticate, requirePermission("users:read"), async (request, response) => {
  const user = await User.findById(objectId(request.params.id));
  if (!user) throw new HttpError(404, "user_not_found");
  response.json(userDto(user));
});

authRouter.get("/roles", authenticate, requirePermission("users:read"), (_request, response) => {
  response.json({
    roles: ["owner", "admin", "manager", "cashier", "inventory_manager"],
  });
});

authRouter.get("/permissions", authenticate, requirePermission("users:read"), (_request, response) => {
  response.json({ permissions: allPermissions });
});

authRouter.post("/users", authenticate, requirePermission("users:manage"), async (request, response) => {
  const input = userInputSchema.parse(request.body);
  if (input.role === "owner") throw new HttpError(403, "owner_role_protected");
  const user = await new User({
    email: input.email,
    displayName: input.displayName,
    phone: input.phone,
    passwordHash: await hashPassword(input.password),
    role: input.role,
    permissions: normalizedPermissions(input.role, input.permissions),
    active: input.active,
  }).save();
  response.status(201).json(userDto(user));
});

authRouter.patch(
  "/users/:id",
  authenticate,
  requirePermission("users:manage"),
  async (request, response) => {
    const id = objectId(request.params.id);
    const input = userUpdateSchema.parse(request.body);
    if (Object.keys(input).length === 0) throw new HttpError(400, "empty_update");

    const session = await mongoose.startSession();
    let updatedUser: AuthUser | undefined;
    try {
      await session.withTransaction(async () => {
        const user = await User.findById(id).session(session);
        if (!user) throw new HttpError(404, "user_not_found");
        if (isOwnerProtected(request.principal?.role ?? "staff", user.role)) {
          throw new HttpError(403, "owner_protected");
        }
        const nextRole = input.role ?? user.role;
        const nextActive = input.active ?? user.active;
        const nextPermissions =
          input.permissions !== undefined || input.role !== undefined
            ? normalizedPermissions(
                nextRole,
                input.permissions ?? (nextRole === "admin" ? allPermissions : ["inventory:read"]),
              )
            : user.permissions;
        const accessChanged =
          input.password !== undefined ||
          nextRole !== user.role ||
          nextActive !== user.active ||
          JSON.stringify([...nextPermissions].sort()) !== JSON.stringify([...user.permissions].sort());
        if (
          user.isBootstrapAdmin &&
          (nextRole !== "owner" && nextRole !== "admin" || !nextActive)
        ) {
          throw new HttpError(409, "bootstrap_admin_protected");
        }
        if (
          request.principal?.id === user._id.toString() &&
          (nextRole !== "admin" || !nextActive)
        ) {
          throw new HttpError(409, "cannot_disable_self");
        }

        if (input.displayName !== undefined) user.displayName = input.displayName;
        if (input.phone !== undefined) user.phone = input.phone;
        if (input.password !== undefined) {
          user.passwordHash = await hashPassword(input.password);
        }
        if (input.role !== undefined) user.role = input.role;
        user.permissions = nextPermissions;
        if (input.active !== undefined) user.active = input.active;
        if (accessChanged) user.tokenVersion += 1;

        await user.save({ session });
        if (!request.principal?.businessId) throw new HttpError(409, "tenant_unconfigured");
        await AuditLog.create([{
          businessId: request.principal.businessId,
          actorUserId: request.principal!.id,
          action: "user.updated",
          targetType: "User",
          targetId: user._id,
          metadata: {
            role: input.role,
            active: input.active,
            passwordChanged: input.password !== undefined,
          },
        }], { session });
        updatedUser = userDto(user);
      });
    } finally {
      await session.endSession();
    }

    if (!updatedUser) throw new Error("User update transaction completed without a result");
    response.json(updatedUser);
  },
);

authRouter.patch(
  "/users/:id/status",
  authenticate,
  requirePermission("users:manage"),
  async (request, response) => {
    const id = objectId(request.params.id);
    const input = z.object({ active: z.boolean() }).parse(request.body);
    const user = await User.findById(id);
    if (!user) throw new HttpError(404, "user_not_found");
    if (isOwnerProtected(request.principal?.role ?? "staff", user.role)) {
      throw new HttpError(409, "owner_status_protected");
    }
    if (request.principal?.id === user._id.toString()) {
      throw new HttpError(409, "cannot_disable_self");
    }
    user.active = input.active;
    user.tokenVersion += 1;
    await user.save();
    if (!request.principal?.businessId) throw new HttpError(409, "tenant_unconfigured");
    await AuditLog.create({
      businessId: request.principal.businessId,
      actorUserId: request.principal!.id,
      action: input.active ? "user.activated" : "user.deactivated",
      targetType: "User",
      targetId: user._id,
    });
    response.json(userDto(user));
  },
);

authRouter.delete(
  "/users/:id",
  authenticate,
  requirePermission("users:manage"),
  async (request, response) => {
    const id = objectId(request.params.id);
    const user = await User.findById(id);
    if (!user) throw new HttpError(404, "user_not_found");
    if (isOwnerProtected(request.principal?.role ?? "staff", user.role)) {
      throw new HttpError(409, "owner_status_protected");
    }
    if (user.isBootstrapAdmin) throw new HttpError(409, "bootstrap_admin_protected");
    if (request.principal?.id === user._id.toString()) {
      throw new HttpError(409, "cannot_disable_self");
    }
    if (!user.active) {
      response.status(204).end();
      return;
    }
    user.active = false;
    user.tokenVersion += 1;
    await user.save();
    response.status(204).end();
  },
);
