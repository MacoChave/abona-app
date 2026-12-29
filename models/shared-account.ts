import mongoose, { Schema, type Model, type Types } from "mongoose";
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  BILLING_TYPES,
  SPLIT_TYPES,
  type AccountStatus,
  type SplitType,
} from "@/features/accounts/constants";
import type { Period } from "@/lib/dates";

export interface MonthlyBilling {
  type: "monthly";
  /** 1 a 31. En un mes más corto se cobra el último día. */
  day: number;
  /** Total del mes en centavos. Con reparto fijo es la suma de las partes. */
  amount: number;
  /** Próximo mes por generar. Avanza con cada generación, así un mes no se cobra dos veces. */
  nextPeriod: Period;
}

export type Billing = { type: "once" } | MonthlyBilling;

interface AccountBase {
  _id: Types.ObjectId;
  creditorId: Types.ObjectId;
  name: string;
  description?: string;
  currency: "GTQ";
  status: AccountStatus;
  /** Carpeta de comprobantes en el Drive del acreedor. */
  driveFolderId?: string;
  driveFolderUrl?: string;
  /** La carpeta se borró o la aplicación perdió el acceso. */
  driveFolderMissing?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExpenseAccountRecord extends AccountBase {
  type: "expense";
  billing: Billing;
  split: SplitType;
  /** El acreedor paga una parte del gasto. Siempre false con monto fijo. */
  includesCreditor: boolean;
}

export interface LoanAccountRecord extends AccountBase {
  type: "loan";
  billing?: undefined;
  split?: undefined;
  includesCreditor?: undefined;
}

export type SharedAccountRecord = ExpenseAccountRecord | LoanAccountRecord;

const billingSchema: Schema<Billing> = new Schema<Billing>(
  {
    type: { type: String, enum: BILLING_TYPES, required: true },
    day: { type: Number, min: 1, max: 31 },
    amount: { type: Number, min: 1, validate: Number.isSafeInteger },
    nextPeriod: { type: String },
  },
  { _id: false },
);

const sharedAccountSchema: Schema<SharedAccountRecord> = new Schema<SharedAccountRecord>(
  {
    creditorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    currency: { type: String, enum: ["GTQ"], required: true, default: "GTQ" },
    status: { type: String, enum: ACCOUNT_STATUSES, required: true, default: "active" },
    driveFolderId: { type: String },
    driveFolderUrl: { type: String },
    driveFolderMissing: { type: Boolean },
    type: { type: String, enum: ACCOUNT_TYPES, required: true },
    billing: { type: billingSchema },
    split: { type: String, enum: SPLIT_TYPES },
    includesCreditor: { type: Boolean },
  },
  { timestamps: true, versionKey: false, collection: "sharedaccounts" },
);

sharedAccountSchema.index({ creditorId: 1, status: 1 });
// Cada cuenta tiene su propia carpeta de comprobantes.
sharedAccountSchema.index(
  { creditorId: 1, driveFolderId: 1 },
  { unique: true, partialFilterExpression: { driveFolderId: { $exists: true } } },
);
// Lo que busca la tarea de cargos mensuales.
sharedAccountSchema.index({ status: 1, "billing.type": 1, "billing.nextPeriod": 1 });

export const SharedAccountModel: Model<SharedAccountRecord> =
  (mongoose.models.SharedAccount as Model<SharedAccountRecord> | undefined) ??
  mongoose.model<SharedAccountRecord>("SharedAccount", sharedAccountSchema);
