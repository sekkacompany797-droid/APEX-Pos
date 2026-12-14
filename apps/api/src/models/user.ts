import { Schema, model } from "mongoose";
import { permissionSchema, type Permission } from "@apex-pos/shared/auth";

export interface UserRecord {
  email: string;
  displayName: string;
  passwordHash: string;
  role: "admin" | "staff";
  permissions: Permission[];
  active: boolean;
  isBootstrapAdmin: boolean;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserRecord>(
  {
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    displayName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, required: true, enum: ["admin", "staff"], default: "staff" },
    permissions: {
      type: [{ type: String, enum: permissionSchema.options }],
      required: true,
      default: ["inventory:read"],
    },
    active: { type: Boolean, required: true, default: true },
    isBootstrapAdmin: { type: Boolean, required: true, default: false },
    tokenVersion: { type: Number, required: true, default: 0, min: 0 },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform: (_document, value) => {
        const { passwordHash: _passwordHash, isBootstrapAdmin: _isBootstrapAdmin, ...safeValue } = value;
        return safeValue;
      },
    },
  },
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index(
  { isBootstrapAdmin: 1 },
  { unique: true, partialFilterExpression: { isBootstrapAdmin: true } },
);
userSchema.index({ active: 1, role: 1 });

export const User = model<UserRecord>("User", userSchema);
