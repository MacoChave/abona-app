import "server-only";
import { MongoServerError } from "mongodb";
import { Types, type ClientSession, type Mongoose, type QueryFilter } from "mongoose";
import { recordUserEvent } from "@/features/audit/service";
import type { Role, UserStatus } from "@/features/users/constants";
import type { CreateUserData, ListUsersFilters, UpdateUserData } from "@/features/users/schemas";
import { AUTH_COLLECTIONS } from "@/lib/collections";
import { connectDb, withTransaction } from "@/lib/db";
import { toSearchRegex } from "@/lib/search";
import { UserModel, type UserDocument, type UserRecord } from "@/models/user";

export const USERS_PAGE_SIZE: number = 20;

export type UserErrorCode =
  | "EMAIL_TAKEN"
  | "NOT_FOUND"
  | "SELF_DISABLE"
  | "SELF_DEMOTE"
  | "SELF_RESET"
  | "USER_DISABLED";

const ERROR_MESSAGES: Record<UserErrorCode, string> = {
  EMAIL_TAKEN: "Ya existe un usuario con ese correo.",
  NOT_FOUND: "Ese usuario ya no existe.",
  SELF_DISABLE: "No puedes desactivar tu propio usuario.",
  SELF_DEMOTE: "No puedes quitarte el rol de admin.",
  SELF_RESET: "No puedes restablecer tu propio acceso desde aquí.",
  USER_DISABLED: "Activa el usuario antes de generar un enlace.",
};

export class UserError extends Error {
  readonly code: UserErrorCode;

  constructor(code: UserErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = "UserError";
    this.code = code;
  }
}

/** Datos que llegan al navegador. */
export interface UserListItem {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  roles: Role[];
  status: UserStatus;
}

export interface UserPage {
  users: UserListItem[];
  total: number;
  page: number;
  pageCount: number;
}

/** null identifica a la línea de comandos. */
export type ActorId = string | null;

function toListItem(user: UserRecord): UserListItem {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    roles: [...user.roles],
    status: user.status,
  };
}

async function findUserOrThrow(id: string, session: ClientSession): Promise<UserDocument> {
  const user: UserDocument | null = await UserModel.findById(id).session(session);
  if (!user) throw new UserError("NOT_FOUND");
  return user;
}

async function deleteSessions(userId: Types.ObjectId, session: ClientSession): Promise<void> {
  const { connection }: Mongoose = await connectDb();
  await connection.collection(AUTH_COLLECTIONS.sessions).deleteMany({ userId }, { session });
}

/** Los enlaces de acceso guardan el id de la persona como valor de la verificación. */
async function deleteAccessLinks(userId: Types.ObjectId, session: ClientSession): Promise<void> {
  const { connection }: Mongoose = await connectDb();
  await connection
    .collection(AUTH_COLLECTIONS.verifications)
    .deleteMany({ value: userId.toString() }, { session });
}

async function hasCredentials(userId: Types.ObjectId, session: ClientSession): Promise<boolean> {
  const { connection }: Mongoose = await connectDb();
  const count: number = await connection
    .collection(AUTH_COLLECTIONS.credentials)
    .countDocuments({ userId }, { session, limit: 1 });
  return count > 0;
}

export async function listUsers(filters: ListUsersFilters): Promise<UserPage> {
  await connectDb();
  const query: QueryFilter<UserRecord> = {};
  if (filters.q) {
    const regex: RegExp = toSearchRegex(filters.q);
    query.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }
  if (filters.rol) query.roles = filters.rol;
  if (filters.estado) query.status = filters.estado;

  const total: number = await UserModel.countDocuments(query);
  const pageCount: number = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));
  const page: number = Math.min(filters.pagina, pageCount);
  const users: UserRecord[] = await UserModel.find(query)
    .collation({ locale: "es", strength: 1 })
    .sort({ name: 1, _id: 1 })
    .skip((page - 1) * USERS_PAGE_SIZE)
    .limit(USERS_PAGE_SIZE)
    .lean<UserRecord[]>();
  return { users: users.map(toListItem), total, page, pageCount };
}

export async function createUser(actorId: ActorId, data: CreateUserData): Promise<UserListItem> {
  try {
    return await withTransaction(async (session: ClientSession): Promise<UserListItem> => {
      const user: UserDocument = new UserModel({ ...data, status: "invited" });
      await user.save({ session });
      await recordUserEvent(
        { actorId, action: "user.invited", userId: user.id, meta: { roles: data.roles } },
        session,
      );
      return toListItem(user);
    });
  } catch (error: unknown) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new UserError("EMAIL_TAKEN");
    }
    throw error;
  }
}

export async function updateUser(actorId: string, data: UpdateUserData): Promise<UserListItem> {
  return withTransaction(async (session: ClientSession): Promise<UserListItem> => {
    const user: UserDocument = await findUserOrThrow(data.id, session);
    if (actorId === user.id && !data.roles.includes("admin")) throw new UserError("SELF_DEMOTE");

    const before: UserListItem = toListItem(user);
    const after: UserListItem = {
      ...before,
      name: data.name,
      phone: data.phone ?? null,
      roles: data.roles,
    };
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const field of ["name", "phone", "roles"] as const) {
      if (JSON.stringify(before[field]) !== JSON.stringify(after[field])) {
        changes[field] = { from: before[field], to: after[field] };
      }
    }
    if (Object.keys(changes).length === 0) return before;

    user.set({ name: after.name, phone: data.phone, roles: after.roles });
    await user.save({ session });
    await recordUserEvent(
      { actorId, action: "user.updated", userId: user.id, meta: { changes } },
      session,
    );
    return after;
  });
}

export async function setUserStatus(
  actorId: string,
  userId: string,
  enabled: boolean,
): Promise<UserListItem> {
  return withTransaction(async (session: ClientSession): Promise<UserListItem> => {
    const user: UserDocument = await findUserOrThrow(userId, session);
    if (!enabled && actorId === user.id) throw new UserError("SELF_DISABLE");
    if (enabled !== (user.status === "disabled")) return toListItem(user);

    if (enabled) {
      // Quien nunca aceptó la invitación vuelve a quedar invitado.
      user.status = (await hasCredentials(user._id, session)) ? "active" : "invited";
    } else {
      user.status = "disabled";
      await deleteSessions(user._id, session);
      await deleteAccessLinks(user._id, session);
    }
    await user.save({ session });
    await recordUserEvent(
      { actorId, action: enabled ? "user.enabled" : "user.disabled", userId: user.id },
      session,
    );
    return toListItem(user);
  });
}

/** Cierra las sesiones y anula los enlaces previos, antes de emitir uno nuevo. */
export async function prepareAccessReset(actorId: ActorId, userId: string): Promise<UserListItem> {
  return withTransaction(async (session: ClientSession): Promise<UserListItem> => {
    const user: UserDocument = await findUserOrThrow(userId, session);
    if (actorId === user.id) throw new UserError("SELF_RESET");
    if (user.status === "disabled") throw new UserError("USER_DISABLED");

    await deleteSessions(user._id, session);
    await deleteAccessLinks(user._id, session);
    await recordUserEvent(
      { actorId, action: "user.access_link_created", userId: user.id },
      session,
    );
    return toListItem(user);
  });
}

export async function findUserStatus(userId: string): Promise<UserStatus | undefined> {
  const user: Pick<UserRecord, "status"> | null = await UserModel.findById(userId)
    .select("status")
    .lean<Pick<UserRecord, "status">>();
  return user?.status;
}

/** Pasa de invitado a activo; no hace nada si ya estaba activo. */
export async function activateInvitedUser(userId: string): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const user: UserDocument | null = await UserModel.findOneAndUpdate(
      { _id: userId, status: "invited" },
      { status: "active" },
      { session },
    );
    if (user) {
      await recordUserEvent({ actorId: userId, action: "user.activated", userId }, session);
    }
  });
}
