import { randomBytes } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose, { Types } from "mongoose";
import {
  authSessionSchema,
  authUserSchema,
  loginInputSchema,
  paginatedUsersSchema,
  userInputSchema,
  userListQuerySchema,
  userUpdateSchema,
  type AuthUser,
} from "@apex-pos/shared/auth";
import { getJwtSecret } from "../config/env.js";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { User, type UserRecord } from "../models/user.js";
import { hashPassword, verifyPassword } from "../security/password.js";
import { accessTokenLifetimeSeconds, issueAccessToken } from "../security/tokens.js";
import {
  allPermissions,
  effectivePermissions,
  normalizedPermissions,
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

function userDto(user: mongoose.HydratedDocument<UserRecord>): AuthUser {
  return authUserSchema.parse({
    id: user._id.toString(),
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    permissions: effectivePermissions(user.role, user.permissions),
    active: user.active,
  });
}

function objectId(value: string | undefined) {
  if (!value || !/^[a-f\d]{24}$/i.test(value)) throw new HttpError(400, "invalid_identifier");
  return new Types.ObjectId(value);
}

const dummyPasswordHash = await hashPassword(randomBytes(32).toString("base64"));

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

  const userResponse = userDto(user);
  const accessToken = issueAccessToken(userResponse, secret, user.tokenVersion);
  response.json(
    authSessionSchema.parse({
      accessToken,
      tokenType: "Bearer",
      expiresIn: accessTokenLifetimeSeconds,
      user: userResponse,
    }),
  );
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

authRouter.get("/users", authenticate, requirePermission("users:read"), async (request, response) => {
  const query = userListQuerySchema.parse(request.query);
  const filter: Record<string, unknown> = {};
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

authRouter.post("/users", authenticate, requirePermission("users:manage"), async (request, response) => {
  const input = userInputSchema.parse(request.body);
  const user = await new User({
    email: input.email,
    displayName: input.displayName,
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
          (nextRole !== "admin" || !nextActive)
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
        if (input.password !== undefined) {
          user.passwordHash = await hashPassword(input.password);
        }
        if (input.role !== undefined) user.role = input.role;
        user.permissions = nextPermissions;
        if (input.active !== undefined) user.active = input.active;
        if (accessChanged) user.tokenVersion += 1;

        await user.save({ session });
        updatedUser = userDto(user);
      });
    } finally {
      await session.endSession();
    }

    if (!updatedUser) throw new Error("User update transaction completed without a result");
    response.json(updatedUser);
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
