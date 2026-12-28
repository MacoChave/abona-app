import "server-only";
import { Types, type ClientSession } from "mongoose";
import { AccountError } from "@/features/accounts/errors";
import { recordAccountEvent } from "@/features/audit/service";
import { connectDb, withTransaction } from "@/lib/db";
import {
  createFolder,
  deleteFile,
  exchangeCode,
  findFolder,
  getDriveEmail,
  getGoogleConfig,
  refreshAccessToken,
  requireGoogleConfig,
  revokeToken,
  type DriveFolder,
  type GoogleConfig,
  type GrantedTokens,
} from "@/lib/drive/client";
import { DriveError } from "@/lib/drive/errors";
import { getEnv } from "@/lib/env";
import { decryptSecret, encryptSecret } from "@/lib/secret-box";
import { SharedAccountModel, type SharedAccountRecord } from "@/models/shared-account";
import { UserModel, type DriveLink, type UserRecord } from "@/models/user";

export type DriveStatus = "unconfigured" | "disconnected" | "revoked" | "connected";

export interface DriveConnection {
  status: DriveStatus;
  email: string | null;
}

async function readDrive(userId: string): Promise<DriveLink | undefined> {
  await connectDb();
  const user: Pick<UserRecord, "drive"> | null = await UserModel.findById(userId)
    .select("+drive")
    .lean<Pick<UserRecord, "drive">>();
  return user?.drive;
}

export async function getDriveConnection(userId: string): Promise<DriveConnection> {
  if (!getGoogleConfig()) return { status: "unconfigured", email: null };
  const drive: DriveLink | undefined = await readDrive(userId);
  return { status: drive?.status ?? "disconnected", email: drive?.email ?? null };
}

/** Guarda el permiso que la persona dio en Google. false si no marcó el acceso a Drive. */
export async function connectDrive(userId: string, code: string): Promise<boolean> {
  const { encryptionKey }: GoogleConfig = requireGoogleConfig();
  const tokens: GrantedTokens | null = await exchangeCode(code);
  if (!tokens) return false;
  const drive: DriveLink = {
    email: await getDriveEmail(tokens.accessToken),
    refreshTokenEnc: encryptSecret(tokens.refreshToken, encryptionKey, userId),
    status: "connected",
  };
  await connectDb();
  await UserModel.updateOne({ _id: userId }, { $set: { drive } });
  // Puede ser otra cuenta de Google o una carpeta restaurada: se vuelve a comprobar al subir.
  await SharedAccountModel.updateMany(
    { creditorId: userId, driveFolderMissing: true },
    { $unset: { driveFolderMissing: 1 } },
  );
  return true;
}

/** Quita el permiso en Google y en la base. Los archivos se quedan en su Drive. */
export async function disconnectDrive(userId: string): Promise<void> {
  const drive: DriveLink | undefined = await readDrive(userId);
  if (!drive) return;
  await UserModel.updateOne({ _id: userId }, { $unset: { drive: 1 } });
  const config: GoogleConfig | null = getGoogleConfig();
  const token: string | null = config
    ? decryptSecret(drive.refreshTokenEnc, config.encryptionKey, userId)
    : null;
  if (token) await revokeToken(token);
}

/** Token de corta duración del acreedor. Si Google ya no lo acepta, marca la conexión. */
export async function getAccessToken(creditorId: string): Promise<string> {
  const { encryptionKey }: GoogleConfig = requireGoogleConfig();
  const drive: DriveLink | undefined = await readDrive(creditorId);
  if (drive?.status !== "connected") throw new DriveError("DISCONNECTED");
  const refreshToken: string | null = decryptSecret(drive.refreshTokenEnc, encryptionKey, creditorId);
  const accessToken: string | null = refreshToken ? await refreshAccessToken(refreshToken) : null;
  if (!accessToken) {
    // Solo si sigue siendo el mismo token: la persona pudo reconectar mientras tanto.
    await UserModel.updateOne(
      { _id: creditorId, "drive.refreshTokenEnc": drive.refreshTokenEnc },
      { $set: { "drive.status": "revoked" } },
    );
    throw new DriveError("DISCONNECTED");
  }
  return accessToken;
}

type FolderAccount = Pick<
  SharedAccountRecord,
  "_id" | "name" | "driveFolderId" | "driveFolderUrl" | "driveFolderMissing"
>;

/** Se pueden subir comprobantes a esta cuenta, según lo último que se supo de Drive. */
export function canAttach(
  { status }: DriveConnection,
  { driveFolderMissing }: Pick<FolderAccount, "driveFolderMissing">,
): boolean {
  return status === "connected" && !driveFolderMissing;
}

/** Carpeta lista para guardar. La crea si la cuenta aún no tiene, como las de la fase 2. */
export async function ensureFolder(account: FolderAccount, accessToken: string): Promise<string> {
  if (!account.driveFolderId) {
    const created: DriveFolder = await createFolder(accessToken, account.name);
    const { modifiedCount }: { modifiedCount: number } = await SharedAccountModel.updateOne(
      { _id: account._id, driveFolderId: { $exists: false } },
      {
        $set: { driveFolderId: created.id, driveFolderUrl: created.url },
        $unset: { driveFolderMissing: 1 },
      },
    );
    if (modifiedCount === 1) return created.id;
    // Otra subida la creó primero: se usa esa y se borra esta, que está vacía.
    await deleteFile(accessToken, created.id).catch((): void => undefined);
    const current: FolderAccount | null = await SharedAccountModel.findById(
      account._id,
    ).lean<FolderAccount>();
    if (!current?.driveFolderId) throw new DriveError("UNAVAILABLE");
    return current.driveFolderId;
  }
  // Drive acepta archivos en una carpeta de la papelera, así que se revisa antes de subir.
  if (await findFolder(accessToken, account.driveFolderId)) return account.driveFolderId;
  await SharedAccountModel.updateOne(
    { _id: account._id, driveFolderId: account.driveFolderId },
    { $set: { driveFolderMissing: true } },
  );
  throw new DriveError("FOLDER_MISSING");
}

async function findOwnAccount(creditorId: string, accountId: string): Promise<SharedAccountRecord> {
  await connectDb();
  const account: SharedAccountRecord | null = await SharedAccountModel.findOne({
    _id: accountId,
    creditorId,
  }).lean<SharedAccountRecord>();
  if (!account) throw new AccountError("NOT_FOUND");
  if (account.status === "archived") throw new AccountError("ARCHIVED");
  return account;
}

async function saveFolder(
  creditorId: string,
  accountId: Types.ObjectId,
  { id, url }: DriveFolder,
): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    await SharedAccountModel.updateOne(
      { _id: accountId, creditorId },
      { $set: { driveFolderId: id, driveFolderUrl: url }, $unset: { driveFolderMissing: 1 } },
      { session },
    );
    await recordAccountEvent(
      { actorId: creditorId, action: "account.folder_changed", accountId, meta: { folderId: id } },
      session,
    );
  });
}

/** Crea la carpeta de la cuenta, o una nueva si la anterior se perdió. */
export async function createAccountFolder(creditorId: string, accountId: string): Promise<void> {
  const account: SharedAccountRecord = await findOwnAccount(creditorId, accountId);
  if (account.driveFolderId && !account.driveFolderMissing) return;
  const accessToken: string = await getAccessToken(creditorId);
  await saveFolder(creditorId, account._id, await createFolder(accessToken, account.name));
}

/** Usa una carpeta que el acreedor eligió con Google Picker. */
export async function chooseAccountFolder(
  creditorId: string,
  accountId: string,
  folderId: string,
): Promise<void> {
  const account: SharedAccountRecord = await findOwnAccount(creditorId, accountId);
  const folder: DriveFolder | null = await findFolder(await getAccessToken(creditorId), folderId);
  if (!folder) throw new DriveError("INVALID_FOLDER");
  await saveFolder(creditorId, account._id, folder);
}

export interface PickerSession {
  accessToken: string;
  apiKey: string;
  /** Número del proyecto de Google Cloud: es el inicio del id de cliente. */
  appId: string;
}

export function isPickerAvailable(): boolean {
  return Boolean(getGoogleConfig() && getEnv().NEXT_PUBLIC_GOOGLE_PICKER_API_KEY);
}

/** Lo que Google Picker necesita en el navegador del acreedor. El token dura una hora. */
export async function getPickerSession(creditorId: string): Promise<PickerSession> {
  const { clientId }: GoogleConfig = requireGoogleConfig();
  const apiKey: string | undefined = getEnv().NEXT_PUBLIC_GOOGLE_PICKER_API_KEY;
  if (!apiKey) throw new DriveError("NOT_CONFIGURED");
  return {
    accessToken: await getAccessToken(creditorId),
    apiKey,
    appId: clientId.split("-")[0] ?? "",
  };
}
