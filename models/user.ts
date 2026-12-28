import mongoose, { Schema, type HydratedDocument, type Model, type Types } from "mongoose";
import { AUTH_COLLECTIONS } from "@/lib/collections";
import { ROLES, USER_STATUSES, type Role, type UserStatus } from "@/features/users/constants";

/** Documento compartido con Better Auth, que escribe en la misma colección. */
export interface UserRecord {
  _id: Types.ObjectId;
  name: string;
  username: string;
  /** Marcador interno si la persona no dio correo; ver `contactEmail`. */
  email: string;
  emailVerified: boolean;
  image?: string | null;
  phone?: string | null;
  roles: Role[];
  status: UserStatus;
  /** Quien lo creó. Vacío si se registró por su cuenta o vino de la línea de comandos. */
  createdBy?: Types.ObjectId;
  /** Acreedores que lo tienen como deudor. */
  creditorIds: Types.ObjectId[];
  /** Solo se lee al pedirlo con `select("+drive")`. */
  drive?: DriveLink;
  createdAt: Date;
  updatedAt: Date;
}

/** Google Drive del acreedor. */
export interface DriveLink {
  email: string;
  /** Cifrado con TOKEN_ENCRYPTION_KEY. */
  refreshTokenEnc: string;
  status: "connected" | "revoked";
}

export type UserDocument = HydratedDocument<UserRecord>;

const driveSchema: Schema<DriveLink> = new Schema<DriveLink>(
  {
    email: { type: String, required: true },
    refreshTokenEnc: { type: String, required: true },
    status: { type: String, enum: ["connected", "revoked"], required: true },
  },
  { _id: false },
);

const userSchema: Schema<UserRecord> = new Schema<UserRecord>(
  {
    name: { type: String, required: true, trim: true },
    username: { type: String, required: true, unique: true, sparse: true, lowercase: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    emailVerified: { type: Boolean, required: true, default: false },
    image: { type: String },
    phone: { type: String },
    roles: { type: [{ type: String, enum: ROLES }], required: true },
    status: { type: String, enum: USER_STATUSES, required: true, default: "invited" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    creditorIds: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [], index: true },
    drive: { type: driveSchema, select: false },
  },
  { timestamps: true, versionKey: false, collection: AUTH_COLLECTIONS.users },
);

export const UserModel: Model<UserRecord> =
  (mongoose.models.User as Model<UserRecord> | undefined) ??
  mongoose.model<UserRecord>("User", userSchema);
