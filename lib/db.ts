import "server-only";
import mongoose, { type ClientSession, type Mongoose } from "mongoose";
import { AUTH_COLLECTIONS } from "@/lib/collections";
import { getEnv } from "@/lib/env";
import { AuditLogModel } from "@/models/audit-log";
import { ChargeModel } from "@/models/charge";
import { DepositModel } from "@/models/deposit";
import { ParticipantModel } from "@/models/participant";
import { RateWindowModel } from "@/models/rate-window";
import { SharedAccountModel } from "@/models/shared-account";
import { UserModel } from "@/models/user";

type GlobalWithDb = typeof globalThis & { __abonaDb?: Promise<Mongoose> };

const globalWithDb: GlobalWithDb = globalThis;

/** Índices propios. Better Auth crea los suyos (token, userId, identifier, key) al iniciar. */
async function ensureIndexes(): Promise<void> {
  const { connection }: Mongoose = mongoose;
  await Promise.all([
    UserModel.init(),
    AuditLogModel.init(),
    SharedAccountModel.init(),
    ParticipantModel.init(),
    ChargeModel.init(),
    DepositModel.init(),
    RateWindowModel.init(),
    connection
      .collection(AUTH_COLLECTIONS.sessions)
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    connection
      .collection(AUTH_COLLECTIONS.credentials)
      .createIndex({ providerId: 1, accountId: 1 }, { unique: true }),
    connection
      .collection(AUTH_COLLECTIONS.verifications)
      .createIndexes([
        { key: { value: 1 } },
        { key: { expiresAt: 1 }, expireAfterSeconds: 0 },
      ]),
  ]);
}

async function connect(): Promise<Mongoose> {
  const instance: Mongoose = await mongoose.connect(getEnv().MONGODB_URI, {
    serverSelectionTimeoutMS: 10_000,
  });
  await ensureIndexes();
  return instance;
}

/** Conexión única por proceso; sobrevive a las recargas de desarrollo. */
export function connectDb(): Promise<Mongoose> {
  globalWithDb.__abonaDb ??= connect().catch(async (error: unknown): Promise<never> => {
    globalWithDb.__abonaDb = undefined;
    await mongoose.disconnect();
    throw error;
  });
  return globalWithDb.__abonaDb;
}

export async function withTransaction<T>(
  work: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const { connection }: Mongoose = await connectDb();
  return connection.withSession(
    (session: ClientSession): Promise<T> => session.withTransaction(() => work(session)),
  );
}
