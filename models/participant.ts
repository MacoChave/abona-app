import mongoose, { Schema, type Model, type Types } from "mongoose";
import {
  FREQUENCIES,
  PARTICIPANT_STATUSES,
  type Frequency,
  type ParticipantStatus,
} from "@/features/accounts/constants";

export interface LoanTerms {
  principal: number;
  installments: number;
  frequency: Frequency;
  firstDueDate: Date;
  disbursedAt: Date;
}

/** Un deudor dentro de una cuenta en común. */
export interface ParticipantRecord {
  _id: Types.ObjectId;
  accountId: Types.ObjectId;
  creditorId: Types.ObjectId;
  /** Vacío si solo usa el enlace. */
  userId?: Types.ObjectId;
  displayName: string;
  /** Orden de alta: decide a quién le tocan los centavos sobrantes. */
  position: number;
  /** Gasto: centavos si el reparto es fijo, puntos base si es por porcentaje. */
  share?: number;
  loan?: LoanTerms;
  /** Subirla revoca el enlace anterior. Los registros de la fase 2 no la tienen y valen 1. */
  linkVersion?: number;
  /** Ausente equivale a true. */
  linkEnabled?: boolean;
  status: ParticipantStatus;
  createdAt: Date;
  updatedAt: Date;
}

const loanSchema: Schema<LoanTerms> = new Schema<LoanTerms>(
  {
    principal: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    installments: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    frequency: { type: String, enum: FREQUENCIES, required: true },
    firstDueDate: { type: Date, required: true },
    disbursedAt: { type: Date, required: true },
  },
  { _id: false },
);

const participantSchema: Schema<ParticipantRecord> = new Schema<ParticipantRecord>(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "SharedAccount", required: true },
    creditorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", index: true },
    displayName: { type: String, required: true, trim: true },
    position: { type: Number, required: true },
    share: { type: Number, min: 1, validate: Number.isSafeInteger },
    loan: { type: loanSchema },
    linkVersion: { type: Number, min: 1, default: 1 },
    linkEnabled: { type: Boolean, default: true },
    status: { type: String, enum: PARTICIPANT_STATUSES, required: true, default: "active" },
  },
  { timestamps: true, versionKey: false, collection: "participants" },
);

participantSchema.index({ accountId: 1, status: 1 });
participantSchema.index(
  { accountId: 1, userId: 1 },
  { unique: true, partialFilterExpression: { userId: { $exists: true } } },
);

export const ParticipantModel: Model<ParticipantRecord> =
  (mongoose.models.Participant as Model<ParticipantRecord> | undefined) ??
  mongoose.model<ParticipantRecord>("Participant", participantSchema);
