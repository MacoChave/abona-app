import mongoose, { Schema, type Model, type Types } from "mongoose";
import {
  DEPOSIT_METHODS,
  DEPOSIT_STATUSES,
  SUBMITTERS,
  type DepositMethod,
  type DepositStatus,
  type FileMimeType,
  type Submitter,
} from "@/features/deposits/constants";

/** Comprobante guardado en el Drive del acreedor. */
export interface DepositFile {
  driveFileId: string;
  /** Detectado por el contenido, no por lo que dijo el navegador. */
  mimeType: FileMimeType;
  size: number;
  sha256: string;
}

export interface DepositRecord {
  _id: Types.ObjectId;
  accountId: Types.ObjectId;
  participantId: Types.ObjectId;
  creditorId: Types.ObjectId;
  /** Centavos. */
  amount: number;
  paidAt: Date;
  bank?: string;
  reference?: string;
  /** Banco y referencia normalizados, para encontrar repetidos. Solo si vienen los dos. */
  referenceKey?: string;
  method: DepositMethod;
  submittedBy: Submitter;
  /** Solo los aprobados reducen el saldo. */
  status: DepositStatus;
  reviewReason?: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  file?: DepositFile;
  createdAt: Date;
  updatedAt: Date;
}

const fileSchema: Schema<DepositFile> = new Schema<DepositFile>(
  {
    driveFileId: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
  },
  { _id: false },
);

const depositSchema: Schema<DepositRecord> = new Schema<DepositRecord>(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "SharedAccount", required: true },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant", required: true },
    creditorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    amount: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    paidAt: { type: Date, required: true },
    bank: { type: String, trim: true },
    reference: { type: String, trim: true },
    referenceKey: { type: String },
    method: { type: String, enum: DEPOSIT_METHODS, required: true },
    submittedBy: { type: String, enum: SUBMITTERS, required: true },
    status: { type: String, enum: DEPOSIT_STATUSES, required: true, default: "pending" },
    reviewReason: { type: String, trim: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    file: { type: fileSchema },
  },
  { timestamps: true, versionKey: false, collection: "deposits" },
);

// Bandeja del acreedor y suma de aprobados por deudor.
depositSchema.index({ creditorId: 1, status: 1, _id: -1 });
depositSchema.index({ participantId: 1, status: 1 });
depositSchema.index({ accountId: 1, _id: -1 });
// Búsqueda de repetidos.
depositSchema.index(
  { creditorId: 1, referenceKey: 1 },
  { partialFilterExpression: { referenceKey: { $exists: true } } },
);
depositSchema.index(
  { creditorId: 1, "file.sha256": 1 },
  { partialFilterExpression: { "file.sha256": { $exists: true } } },
);

export const DepositModel: Model<DepositRecord> =
  (mongoose.models.Deposit as Model<DepositRecord> | undefined) ??
  mongoose.model<DepositRecord>("Deposit", depositSchema);
