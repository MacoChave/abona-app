import mongoose, { Schema, type Model, type Types } from "mongoose";
import { AUDIT_ACTIONS, type AuditAction } from "@/features/audit/constants";

export interface AuditLogRecord {
  _id: Types.ObjectId;
  /** Vacío cuando la acción viene de la línea de comandos. */
  actorId?: Types.ObjectId;
  action: AuditAction;
  entity: "user";
  entityId: Types.ObjectId;
  meta?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const auditLogSchema: Schema<AuditLogRecord> = new Schema<AuditLogRecord>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User" },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    entity: { type: String, enum: ["user"], required: true },
    entityId: { type: Schema.Types.ObjectId, required: true },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: true, versionKey: false, collection: "auditlogs" },
);

auditLogSchema.index({ createdAt: -1, _id: -1 });

export const AuditLogModel: Model<AuditLogRecord> =
  (mongoose.models.AuditLog as Model<AuditLogRecord> | undefined) ??
  mongoose.model<AuditLogRecord>("AuditLog", auditLogSchema);
