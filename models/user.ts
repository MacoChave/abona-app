import mongoose, { Schema, type HydratedDocument, type Model, type Types } from "mongoose";
import { AUTH_COLLECTIONS } from "@/lib/collections";
import { ROLES, USER_STATUSES, type Role, type UserStatus } from "@/features/users/constants";

/** Documento compartido con Better Auth, que escribe en la misma colección. */
export interface UserRecord {
  _id: Types.ObjectId;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  phone?: string | null;
  roles: Role[];
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<UserRecord>;

const userSchema: Schema<UserRecord> = new Schema<UserRecord>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    emailVerified: { type: Boolean, required: true, default: false },
    image: { type: String },
    phone: { type: String },
    roles: { type: [{ type: String, enum: ROLES }], required: true },
    status: { type: String, enum: USER_STATUSES, required: true, default: "invited" },
  },
  { timestamps: true, versionKey: false, collection: AUTH_COLLECTIONS.users },
);

export const UserModel: Model<UserRecord> =
  (mongoose.models.User as Model<UserRecord> | undefined) ??
  mongoose.model<UserRecord>("User", userSchema);
