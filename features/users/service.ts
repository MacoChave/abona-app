import "server-only";
import { MongoServerError } from "mongodb";
import { Types, type ClientSession, type Mongoose, type QueryFilter } from "mongoose";
import { recordUserEvent } from "@/features/audit/service";
import type { Role, UserStatus } from "@/features/users/constants";
import type {
  CreateDebtorData,
  CreateUserData,
  ListDebtorsFilters,
  ListUsersFilters,
  UpdateUserData,
} from "@/features/users/schemas";
import { contactEmail, isPlaceholderEmail, placeholderEmail } from "@/features/users/contact-email";
import { AUTH_COLLECTIONS } from "@/lib/collections";
import { connectDb, withTransaction } from "@/lib/db";
import { DomainError } from "@/lib/domain-error";
import { toSearchRegex } from "@/lib/search";
import { UserModel, type UserDocument, type UserRecord } from "@/models/user";

export const USERS_PAGE_SIZE: number = 20;

export type UserErrorCode =
  | "EMAIL_TAKEN"
  | "USERNAME_TAKEN"
  | "USERNAME_EXISTS"
  | "NOT_FOUND"
  | "SELF_DISABLE"
  | "SELF_DEMOTE"
  | "SELF_RESET"
  | "SELF_DEBTOR"
  | "DEBTOR_BLOCKED"
  | "INVITATION_UNAVAILABLE"
  | "USER_DISABLED";

const ERROR_MESSAGES: Record<UserErrorCode, string> = {
  EMAIL_TAKEN: "Ya existe un usuario con ese correo.",
  USERNAME_TAKEN: "Ese usuario ya está en uso. Elige otro.",
  USERNAME_EXISTS: "Ese usuario ya existe. Confirma si quieres agregarlo a tus deudores.",
  NOT_FOUND: "Ese usuario ya no existe.",
  SELF_DISABLE: "No puedes desactivar tu propio usuario.",
  SELF_DEMOTE: "No puedes quitarte el rol de admin.",
  SELF_RESET: "No puedes restablecer tu propio acceso desde aquí.",
  SELF_DEBTOR: "No puedes agregarte como tu propio deudor.",
  DEBTOR_BLOCKED: "Ese usuario no se puede agregar. Habla con el administrador.",
  INVITATION_UNAVAILABLE: "Solo puedes renovar invitaciones que creaste y nadie ha aceptado.",
  USER_DISABLED: "Activa el usuario antes de generar un enlace.",
};

const ERROR_FIELDS: Partial<Record<UserErrorCode, string>> = {
  EMAIL_TAKEN: "email",
  USERNAME_TAKEN: "username",
};

export class UserError extends DomainError {
  readonly code: UserErrorCode;
  override readonly field?: string;

  constructor(code: UserErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = "UserError";
    this.code = code;
    this.field = ERROR_FIELDS[code];
  }
}

/** Datos que llegan al navegador. */
export interface UserListItem {
  id: string;
  name: string;
  username: string;
  email: string | null;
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
    username: user.username,
    email: contactEmail(user.email),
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

function toTakenError(error: unknown): unknown {
  if (!(error instanceof MongoServerError) || error.code !== 11000) return error;
  const keys: object = (error.keyPattern as object | undefined) ?? {};
  return new UserError("username" in keys ? "USERNAME_TAKEN" : "EMAIL_TAKEN");
}

/** Los marcadores de "sin correo" no cuentan como coincidencia. */
function searchByEmail(regex: RegExp): QueryFilter<UserRecord> {
  return { email: { $regex: regex, $not: /@sin-correo\.invalid$/ } };
}

export async function listUsers(filters: ListUsersFilters): Promise<UserPage> {
  await connectDb();
  const query: QueryFilter<UserRecord> = {};
  if (filters.q) {
    const regex: RegExp = toSearchRegex(filters.q);
    query.$or = [{ name: regex }, { username: regex }, searchByEmail(regex), { phone: regex }];
  }
  if (filters.rol) query.roles = filters.rol;
  if (filters.estado) query.status = filters.estado;
  const { records, ...rest }: RecordPage = await findPage(query, filters.pagina);
  return { ...rest, users: records.map(toListItem) };
}

interface RecordPage {
  records: UserRecord[];
  total: number;
  page: number;
  pageCount: number;
}

async function findPage(
  query: QueryFilter<UserRecord>,
  requestedPage: number,
): Promise<RecordPage> {
  const total: number = await UserModel.countDocuments(query);
  const pageCount: number = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));
  const page: number = Math.min(requestedPage, pageCount);
  const records: UserRecord[] = await UserModel.find(query)
    .collation({ locale: "es", strength: 1 })
    .sort({ name: 1, _id: 1 })
    .skip((page - 1) * USERS_PAGE_SIZE)
    .limit(USERS_PAGE_SIZE)
    .lean<UserRecord[]>();
  return { records, total, page, pageCount };
}

export async function createUser(actorId: ActorId, data: CreateUserData): Promise<UserListItem> {
  try {
    return await withTransaction(async (session: ClientSession): Promise<UserListItem> => {
      const user: UserDocument = new UserModel({
        ...data,
        email: data.email ?? placeholderEmail(),
        status: "invited",
        createdBy: actorId ?? undefined,
      });
      await user.save({ session });
      await recordUserEvent(
        { actorId, action: "user.invited", userId: user.id, meta: { roles: data.roles } },
        session,
      );
      return toListItem(user);
    });
  } catch (error: unknown) {
    throw toTakenError(error);
  }
}

export async function updateUser(actorId: string, data: UpdateUserData): Promise<UserListItem> {
  try {
    return await withTransaction(async (session: ClientSession): Promise<UserListItem> => {
      const user: UserDocument = await findUserOrThrow(data.id, session);
      if (actorId === user.id && !data.roles.includes("admin")) throw new UserError("SELF_DEMOTE");

      const before: UserListItem = toListItem(user);
      const after: UserListItem = {
        ...before,
        name: data.name,
        email: data.email ?? null,
        phone: data.phone ?? null,
        roles: data.roles,
      };
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      for (const field of ["name", "email", "phone", "roles"] as const) {
        if (JSON.stringify(before[field]) !== JSON.stringify(after[field])) {
          changes[field] = { from: before[field], to: after[field] };
        }
      }
      if (Object.keys(changes).length === 0) return before;

      user.set({ name: after.name, phone: data.phone, roles: after.roles });
      if ("email" in changes) {
        // Quitar el correo deja un marcador; uno que ya era marcador se conserva.
        user.email =
          data.email ?? (isPlaceholderEmail(user.email) ? user.email : placeholderEmail());
        user.emailVerified = false;
      }
      await user.save({ session });
      await recordUserEvent(
        { actorId, action: "user.updated", userId: user.id, meta: { changes } },
        session,
      );
      return after;
    });
  } catch (error: unknown) {
    throw toTakenError(error);
  }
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

/** Pasa de invitado a activo y anula sus enlaces; no hace nada si ya estaba activo. */
export async function activateInvitedUser(userId: string): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const user: UserDocument | null = await UserModel.findOneAndUpdate(
      { _id: userId, status: "invited" },
      { status: "active" },
      { session },
    );
    if (user) {
      // Quien creó la invitación pudo guardar el enlace: ya no debe servirle.
      await deleteAccessLinks(user._id, session);
      await recordUserEvent({ actorId: userId, action: "user.activated", userId }, session);
    }
  });
}

export async function recordRegistration(userId: string): Promise<void> {
  await withTransaction(
    (session: ClientSession): Promise<void> =>
      recordUserEvent({ actorId: userId, action: "user.registered", userId }, session),
  );
}

/** Lo que un acreedor ve de un deudor. */
export interface DebtorListItem {
  id: string;
  name: string;
  username: string;
  status: UserStatus;
  /** Lo creó este acreedor y todavía no acepta: puede renovar su invitación. */
  canInvite: boolean;
}

export interface DebtorPage {
  debtors: DebtorListItem[];
  total: number;
  page: number;
  pageCount: number;
}

export interface AddedDebtor {
  user: UserListItem;
  /** false si el usuario ya existía: solo se agregó a la lista del acreedor. */
  isNew: boolean;
}

function canInvite(creditorId: string, user: UserRecord): boolean {
  return user.status === "invited" && user.createdBy?.toString() === creditorId;
}

export async function listDebtors(
  creditorId: string,
  filters: ListDebtorsFilters,
): Promise<DebtorPage> {
  await connectDb();
  const query: QueryFilter<UserRecord> = { creditorIds: new Types.ObjectId(creditorId) };
  if (filters.q) {
    const regex: RegExp = toSearchRegex(filters.q);
    query.$or = [{ name: regex }, { username: regex }];
  }
  const { records, ...rest }: RecordPage = await findPage(query, filters.pagina);
  return {
    ...rest,
    debtors: records.map(
      (user: UserRecord): DebtorListItem => ({
        id: user._id.toString(),
        name: user.name,
        username: user.username,
        status: user.status,
        canInvite: canInvite(creditorId, user),
      }),
    ),
  };
}

/**
 * Crea al deudor. Si el usuario ya existe y el acreedor lo confirma, lo agrega a su lista
 * sin cambiar sus datos y sin emitir un enlace, que le daría acceso a una cuenta ajena.
 */
export async function addDebtor(creditorId: string, data: CreateDebtorData): Promise<AddedDebtor> {
  try {
    return await withTransaction(async (session: ClientSession): Promise<AddedDebtor> => {
      const creditor: Types.ObjectId = new Types.ObjectId(creditorId);
      const { linkExisting, ...fields }: CreateDebtorData = data;
      const existing: UserDocument | null = await UserModel.findOne({
        username: fields.username,
      }).session(session);
      if (!existing) {
        const user: UserDocument = new UserModel({
          ...fields,
          email: fields.email ?? placeholderEmail(),
          roles: ["deudor"],
          status: "invited",
          createdBy: creditor,
          creditorIds: [creditor],
        });
        await user.save({ session });
        await recordUserEvent(
          {
            actorId: creditorId,
            action: "user.invited",
            userId: user.id,
            meta: { roles: user.toObject().roles },
          },
          session,
        );
        return { user: toListItem(user), isNew: true };
      }

      if (existing.id === creditorId) throw new UserError("SELF_DEBTOR");
      if (existing.status === "disabled") throw new UserError("DEBTOR_BLOCKED");
      const isLinked: boolean = existing.creditorIds.some((id: Types.ObjectId): boolean =>
        id.equals(creditor),
      );
      // Un nombre de usuario se repite con facilidad: no se vincula a nadie sin confirmar.
      if (!isLinked && !linkExisting) throw new UserError("USERNAME_EXISTS");
      if (!isLinked) {
        existing.creditorIds.push(creditor);
        if (!existing.roles.includes("deudor")) existing.roles.push("deudor");
        await existing.save({ session });
        await recordUserEvent(
          { actorId: creditorId, action: "user.debtor_added", userId: existing.id },
          session,
        );
      }
      return { user: toListItem(existing), isNew: false };
    });
  } catch (error: unknown) {
    throw toTakenError(error);
  }
}

/** Anula la invitación anterior de un deudor propio que todavía no la acepta. */
export async function prepareDebtorInvitation(
  creditorId: string,
  userId: string,
): Promise<UserListItem> {
  return withTransaction(async (session: ClientSession): Promise<UserListItem> => {
    const user: UserDocument = await findUserOrThrow(userId, session);
    if (!canInvite(creditorId, user)) throw new UserError("INVITATION_UNAVAILABLE");
    await deleteAccessLinks(user._id, session);
    // Escribir el documento hace que choque con una aceptación simultánea.
    user.updatedAt = new Date();
    await user.save({ session });
    await recordUserEvent(
      { actorId: creditorId, action: "user.access_link_created", userId: user.id },
      session,
    );
    return toListItem(user);
  });
}

/** Deudor que se puede agregar a una cuenta en común. */
export interface DebtorOption {
  id: string;
  name: string;
  username: string;
}

/** Toda la lista del acreedor, sin paginar, para los formularios de cuentas. */
export async function listDebtorOptions(creditorId: string): Promise<DebtorOption[]> {
  await connectDb();
  const users: UserRecord[] = await UserModel.find({
    creditorIds: new Types.ObjectId(creditorId),
    status: { $ne: "disabled" },
  })
    .collation({ locale: "es", strength: 1 })
    .sort({ name: 1, _id: 1 })
    .select("name username")
    .lean<UserRecord[]>();
  return users.map(
    (user: UserRecord): DebtorOption => ({
      id: user._id.toString(),
      name: user.name,
      username: user.username,
    }),
  );
}
