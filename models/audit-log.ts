import mongoose, { Schema, type Model, type Types } from "mongoose";
import {
  ACCOUNT_AUDIT_ACTIONS,
  AUDIT_ACTIONS,
  DEPOSIT_AUDIT_ACTIONS,
  type AccountAuditAction,
  type AuditAction,
  type DepositAuditAction,
} from "@/features/audit/constants";

export interface AuditLogRecord {
  _id: Types.ObjectId;
  /** Vacío si viene de la línea de comandos o del enlace de un deudor. */
  actorId?: Types.ObjectId;
  action: AuditAction | AccountAuditAction | DepositAuditAction;
  entity: "user" | "account" | "deposit";
  entityId: Types.ObjectId;
  meta?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const auditLogSchema: Schema<AuditLogRecord> = new Schema<AuditLogRecord>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User" },
    action: { type: String, enum: [...AUDIT_ACTIONS, ...ACCOUNT_AUDIT_ACTIONS, ...DEPOSIT_AUDIT_ACTIONS], required: true },
    entity: { type: String, enum: ["user", "account", "deposit"], required: true },
    entityId: { type: Schema.Types.ObjectId, required: true },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: true, versionKey: false, collection: "auditlogs" },
);

auditLogSchema.index({ entity: 1, createdAt: -1, _id: -1 });

export const AuditLogModel: Model<AuditLogRecord> =
  (mongoose.models.AuditLog as Model<AuditLogRecord> | undefined) ??
  mongoose.model<AuditLogRecord>("AuditLog", auditLogSchema);
