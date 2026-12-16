import { Schema, Types, model } from "mongoose";

export interface AuditLogRecord {
  businessId: Types.ObjectId;
  actorUserId: Types.ObjectId;
  action: string;
  targetType: string;
  targetId?: Types.ObjectId;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const auditLogSchema = new Schema<AuditLogRecord>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, required: true, maxlength: 120 },
    targetType: { type: String, required: true, maxlength: 120 },
    targetId: { type: Schema.Types.ObjectId },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: true, versionKey: false },
);

auditLogSchema.index({ businessId: 1, createdAt: -1 });

export const AuditLog = model<AuditLogRecord>("AuditLog", auditLogSchema);
