import mongoose, { Schema, type Model, type Types } from "mongoose";
import type { Period } from "@/lib/dates";

/** Lo que un deudor debe por un gasto o por una cuota de préstamo. */
export interface ChargeRecord {
  _id: Types.ObjectId;
  accountId: Types.ObjectId;
  participantId: Types.ObjectId;
  /** Une las partes de un mismo gasto, que se anulan juntas. */
  groupId: Types.ObjectId;
  concept: string;
  /** Solo en gastos mensuales. */
  period?: Period;
  /** Solo en préstamos: 1..n. */
  installment?: number;
  amount: number;
  /** Solo en gastos: total del gasto, con la parte del acreedor si participa. */
  expenseTotal?: number;
  dueDate?: Date;
  voided: boolean;
  voidedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const chargeSchema: Schema<ChargeRecord> = new Schema<ChargeRecord>(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "SharedAccount", required: true, index: true },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
    groupId: { type: Schema.Types.ObjectId, required: true },
    concept: { type: String, required: true, trim: true },
    period: { type: String },
    installment: { type: Number, min: 1 },
    amount: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    expenseTotal: { type: Number, min: 1, validate: Number.isSafeInteger },
    dueDate: { type: Date },
    voided: { type: Boolean, required: true, default: false },
    voidedAt: { type: Date },
  },
  { timestamps: true, versionKey: false, collection: "charges" },
);

// Segunda barrera contra duplicados, además de `billing.nextPeriod`.
chargeSchema.index(
  { participantId: 1, period: 1 },
  { unique: true, partialFilterExpression: { voided: false, period: { $exists: true } } },
);
chargeSchema.index(
  { participantId: 1, installment: 1 },
  { unique: true, partialFilterExpression: { voided: false, installment: { $exists: true } } },
);

export const ChargeModel: Model<ChargeRecord> =
  (mongoose.models.Charge as Model<ChargeRecord> | undefined) ??
  mongoose.model<ChargeRecord>("Charge", chargeSchema);
