import { Schema, Types, model } from "mongoose";

export interface RefreshTokenRecord {
  businessId: Types.ObjectId | null;
  userId: Types.ObjectId;
  tokenHash: string;
  familyId: string;
  replacedByTokenHash?: string;
  revokedReason?: "logout" | "password-change" | "reuse-detected";
  expiresAt: Date;
  revokedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const refreshTokenSchema = new Schema<RefreshTokenRecord>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    familyId: { type: String, required: true, index: true },
    replacedByTokenHash: { type: String },
    revokedReason: { type: String, enum: ["logout", "password-change", "reuse-detected"] },
    expiresAt: { type: Date, required: true, index: true },
    revokedAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

export const RefreshToken = model<RefreshTokenRecord>("RefreshToken", refreshTokenSchema);
