import "server-only";
import { Types, type ClientSession } from "mongoose";
import type { AccountAuditAction, AuditAction, DepositAuditAction } from "@/features/audit/constants";
import { connectDb } from "@/lib/db";
import { AuditLogModel, type AuditLogRecord } from "@/models/audit-log";
import { UserModel, type UserRecord } from "@/models/user";

export const AUDIT_PAGE_SIZE: number = 30;

export interface AuditEntry {
  id: string;
  action: AuditAction;
  actorName: string;
  targetName: string;
  /** La persona actuó sobre su propio usuario. */
  isSelf: boolean;
  changedFields: string[];
  createdAt: Date;
}

export interface AuditPage {
  entries: AuditEntry[];
  hasMore: boolean;
}

interface RecordUserEventInput {
  actorId: string | null;
  action: AuditAction;
  userId: string;
  meta?: Record<string, unknown>;
}

/** Se escribe en la misma transacción que el cambio: o quedan los dos, o ninguno. */
export async function recordUserEvent(
  { actorId, action, userId, meta }: RecordUserEventInput,
  session: ClientSession,
): Promise<void> {
  await AuditLogModel.create(
    [
      {
        actorId: actorId ? new Types.ObjectId(actorId) : undefined,
        action,
        entity: "user",
        entityId: new Types.ObjectId(userId),
        meta,
      },
    ],
    { session },
  );
}

interface RecordAccountEventInput {
  actorId: string;
  action: AccountAuditAction;
  accountId: Types.ObjectId;
  meta?: Record<string, unknown>;
}

export async function recordAccountEvent(
  { actorId, action, accountId, meta }: RecordAccountEventInput,
  session: ClientSession,
): Promise<void> {
  await AuditLogModel.create(
    [{ actorId: new Types.ObjectId(actorId), action, entity: "account", entityId: accountId, meta }],
    { session },
  );
}

interface RecordDepositEventInput {
  /** null si lo envió el deudor con su enlace. */
  actorId: string | null;
  action: DepositAuditAction;
  depositId: Types.ObjectId;
  meta?: Record<string, unknown>;
}

export async function recordDepositEvent(
  { actorId, action, depositId, meta }: RecordDepositEventInput,
  session: ClientSession,
): Promise<void> {
  await AuditLogModel.create(
    [
      {
        actorId: actorId ? new Types.ObjectId(actorId) : undefined,
        action,
        entity: "deposit",
        entityId: depositId,
        meta,
      },
    ],
    { session },
  );
}

/** Bitácora del admin: solo gestión de usuarios. */
export async function listAuditEntries(page: number): Promise<AuditPage> {
  await connectDb();
  const logs: AuditLogRecord[] = await AuditLogModel.find({ entity: "user" })
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * AUDIT_PAGE_SIZE)
    .limit(AUDIT_PAGE_SIZE + 1)
    .lean<AuditLogRecord[]>();

  const userIds: Types.ObjectId[] = logs.flatMap((log: AuditLogRecord): Types.ObjectId[] =>
    log.actorId ? [log.actorId, log.entityId] : [log.entityId],
  );
  const users: Pick<UserRecord, "_id" | "name">[] = await UserModel.find({ _id: { $in: userIds } })
    .select("name")
    .lean<Pick<UserRecord, "_id" | "name">[]>();
  const names: Map<string, string> = new Map(
    users.map((user: Pick<UserRecord, "_id" | "name">): [string, string] => [
      user._id.toString(),
      user.name,
    ]),
  );

  return {
    hasMore: logs.length > AUDIT_PAGE_SIZE,
    entries: logs.slice(0, AUDIT_PAGE_SIZE).map((log: AuditLogRecord): AuditEntry => {
      const actorId: string | undefined = log.actorId?.toString();
      const targetId: string = log.entityId.toString();
      return {
        id: log._id.toString(),
        action: log.action as AuditAction,
        actorName: actorId ? (names.get(actorId) ?? "Usuario desconocido") : "Sistema",
        targetName: names.get(targetId) ?? "Usuario desconocido",
        isSelf: actorId === targetId,
        changedFields: Object.keys((log.meta?.changes as object | undefined) ?? {}),
        createdAt: log.createdAt,
      };
    }),
  };
}
