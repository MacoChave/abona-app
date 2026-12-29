import "server-only";
import { createHash } from "node:crypto";
import { Types, type ClientSession, type QueryFilter } from "mongoose";
import { AccountError } from "@/features/accounts/errors";
import { participantBalances } from "@/features/accounts/queries";
import { lockAccount } from "@/features/accounts/service";
import { recordDepositEvent } from "@/features/audit/service";
import {
  FILE_EXTENSIONS,
  MAX_FILE_BYTES,
  type FileMimeType,
  type Submitter,
} from "@/features/deposits/constants";
import { DepositError } from "@/features/deposits/errors";
import { detectFileType, receiptFileName, referenceKey } from "@/features/deposits/rules";
import type { DepositData, ReviewDepositData, VoidDepositData } from "@/features/deposits/schemas";
import { getAccessToken, requireFolder } from "@/features/drive/service";
import { fromIsoDate } from "@/lib/dates";
import { connectDb, withTransaction } from "@/lib/db";
import { deleteFile, uploadFile } from "@/lib/drive/client";
import { DepositModel, type DepositFile, type DepositRecord } from "@/models/deposit";
import { ParticipantModel, type ParticipantRecord } from "@/models/participant";
import { SharedAccountModel, type SharedAccountRecord } from "@/models/shared-account";

/** Quién envía el depósito y en qué cuenta. Ya se verificó que puede hacerlo. */
export interface DepositSender {
  participant: ParticipantRecord;
  submittedBy: Submitter;
  /** null con el enlace, que no tiene sesión. */
  actorId: string | null;
}

/** El acreedor de la cuenta o el propio deudor. Para cualquier otro, la cuenta no existe. */
export async function findSender(
  { id, roles }: { id: string; roles: readonly string[] },
  participantId: string,
): Promise<DepositSender> {
  await connectDb();
  const participant: ParticipantRecord | null = Types.ObjectId.isValid(participantId)
    ? await ParticipantModel.findById(participantId).lean<ParticipantRecord>()
    : null;
  if (participant?.creditorId.equals(id) && roles.includes("acreedor")) {
    return { participant, submittedBy: "creditor", actorId: id };
  }
  if (participant?.userId?.equals(id) && roles.includes("deudor")) {
    return { participant, submittedBy: "debtor", actorId: id };
  }
  throw new DepositError("PARTICIPANT_NOT_FOUND");
}

interface Receipt {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: FileMimeType;
  sha256: string;
}

function readReceipt(bytes: Uint8Array<ArrayBuffer>): Receipt {
  if (bytes.byteLength > MAX_FILE_BYTES) throw new DepositError("FILE_SIZE");
  const mimeType: FileMimeType | null = detectFileType(bytes);
  if (!mimeType) throw new DepositError("FILE_TYPE");
  return { bytes, mimeType, sha256: createHash("sha256").update(bytes).digest("hex") };
}

/** Condiciones que hacen repetido a un depósito. Vacío si no hay con qué comparar. */
export function duplicateConditions(
  key: string | undefined,
  sha256: string | undefined,
): QueryFilter<DepositRecord>[] {
  return [...(key ? [{ referenceKey: key }] : []), ...(sha256 ? [{ "file.sha256": sha256 }] : [])];
}

/**
 * Los rechazados y anulados no cuentan: es normal volver a enviarlos. Al deudor solo se le avisa
 * de los suyos, para no revelar depósitos de otros; el acreedor ve el resto en su bandeja.
 */
async function hasDuplicate(
  { participant, submittedBy }: DepositSender,
  key: string | undefined,
  sha256: string | undefined,
): Promise<boolean> {
  const conditions: QueryFilter<DepositRecord>[] = duplicateConditions(key, sha256);
  if (conditions.length === 0) return false;
  const found: object | null = await DepositModel.exists({
    creditorId: participant.creditorId,
    ...(submittedBy === "creditor" ? {} : { participantId: participant._id }),
    status: { $in: ["pending", "approved"] },
    $or: conditions,
  });
  return found !== null;
}

export interface CreateDepositInput {
  sender: DepositSender;
  data: DepositData;
  bytes: Uint8Array<ArrayBuffer> | null;
  /** La persona ya vio el aviso de repetido y quiere enviarlo igual. */
  allowDuplicate: boolean;
}

export interface CreatedDeposit {
  id: string;
  status: "pending" | "approved";
}

/** Primero sube el comprobante y después guarda: si Drive falla, no queda ningún depósito. */
export async function createDeposit({
  sender,
  data,
  bytes,
  allowDuplicate,
}: CreateDepositInput): Promise<CreatedDeposit> {
  const { participant, submittedBy, actorId }: DepositSender = sender;
  const creditorId: string = participant.creditorId.toString();
  await connectDb();
  const account: SharedAccountRecord | null = await SharedAccountModel.findById(
    participant.accountId,
  ).lean<SharedAccountRecord>();
  if (!account) throw new AccountError("NOT_FOUND");
  if (account.status === "archived") throw new AccountError("ARCHIVED");

  // Quien ya salió puede pagar lo que quedó debiendo, pero no adelantar.
  if (participant.status !== "active") {
    const balance: number =
      (await participantBalances([account._id])).get(participant._id.toString())?.balance ?? 0;
    if (balance <= 0) throw new DepositError("PARTICIPANT_NOT_FOUND");
  }

  const receipt: Receipt | null = bytes ? readReceipt(bytes) : null;
  const key: string | undefined = referenceKey(data.bank, data.reference);
  if (!allowDuplicate && (await hasDuplicate(sender, key, receipt?.sha256))) {
    throw new DepositError("DUPLICATE");
  }

  const depositId: Types.ObjectId = new Types.ObjectId();
  let accessToken: string | null = null;
  let file: DepositFile | undefined;
  if (receipt) {
    accessToken = await getAccessToken(creditorId);
    const driveFileId: string = await uploadFile(accessToken, {
      folderId: await requireFolder(account, accessToken),
      name: receiptFileName(
        data.paidAt,
        participant.displayName,
        depositId.toString(),
        FILE_EXTENSIONS[receipt.mimeType],
      ),
      mimeType: receipt.mimeType,
      bytes: receipt.bytes,
    });
    file = {
      driveFileId,
      mimeType: receipt.mimeType,
      size: receipt.bytes.byteLength,
      sha256: receipt.sha256,
    };
  }

  // Lo que registra el acreedor queda aprobado de inmediato.
  const isApproved: boolean = submittedBy === "creditor";
  try {
    await withTransaction(async (session: ClientSession): Promise<void> => {
      // La cuenta pudo archivarse mientras se subía el archivo.
      await lockAccount(creditorId, account._id.toString(), session);
      await DepositModel.insertMany(
        [
          {
            _id: depositId,
            accountId: account._id,
            participantId: participant._id,
            creditorId: participant.creditorId,
            amount: data.amount,
            paidAt: fromIsoDate(data.paidAt),
            bank: data.bank,
            reference: data.reference,
            referenceKey: key,
            method: data.method,
            submittedBy,
            status: isApproved ? "approved" : "pending",
            ...(isApproved ? { reviewedBy: participant.creditorId, reviewedAt: new Date() } : {}),
            file,
          },
        ],
        { session },
      );
      await recordDepositEvent(
        {
          actorId,
          action: "deposit.created",
          depositId,
          meta: { accountId: account._id, submittedBy, amount: data.amount },
        },
        session,
      );
    });
  } catch (error: unknown) {
    // Sin depósito, el archivo quedaría suelto en el Drive del acreedor.
    if (accessToken && file) {
      await deleteFile(accessToken, file.driveFileId).catch((cause: unknown): void => {
        console.error("Quedó un comprobante sin depósito en Drive", cause);
      });
    }
    throw error;
  }
  return { id: depositId.toString(), status: isApproved ? "approved" : "pending" };
}

/** Encuentra el depósito del acreedor y bloquea su cuenta, aunque esté archivada. */
async function lockDeposit(
  creditorId: string,
  depositId: string,
  session: ClientSession,
): Promise<DepositRecord> {
  const filter: QueryFilter<DepositRecord> = { _id: depositId, creditorId };
  // La cuenta de un depósito no cambia. Se lee fuera de la transacción para que esta empiece
  // por el bloqueo: así un cambio de plan simultáneo ve el depósito antes o después, no a medias.
  const { accountId }: Pick<DepositRecord, "accountId"> =
    (await DepositModel.findOne(filter).lean<DepositRecord>()) ??
    ((): never => {
      throw new DepositError("NOT_FOUND");
    })();
  await lockAccount(creditorId, accountId.toString(), session, true);
  const deposit: DepositRecord | null = await DepositModel.findOne(filter)
    .session(session)
    .lean<DepositRecord>();
  if (!deposit) throw new DepositError("NOT_FOUND");
  return deposit;
}

export async function reviewDeposit(creditorId: string, data: ReviewDepositData): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const deposit: DepositRecord = await lockDeposit(creditorId, data.depositId, session);
    if (deposit.status !== "pending") throw new DepositError("ALREADY_REVIEWED");
    const reason: string | undefined = data.decision === "reject" ? data.reason : undefined;
    await DepositModel.updateOne(
      { _id: deposit._id },
      {
        $set: {
          status: data.decision === "approve" ? "approved" : "rejected",
          reviewedBy: new Types.ObjectId(creditorId),
          reviewedAt: new Date(),
          ...(reason ? { reviewReason: reason } : {}),
        },
      },
      { session },
    );
    await recordDepositEvent(
      {
        actorId: creditorId,
        action: data.decision === "approve" ? "deposit.approved" : "deposit.rejected",
        depositId: deposit._id,
        meta: { accountId: deposit.accountId, amount: deposit.amount, reason },
      },
      session,
    );
  });
}

/** Un aprobado no se edita ni se borra: se anula, y su monto vuelve al saldo. */
export async function voidDeposit(
  creditorId: string,
  { depositId, reason }: VoidDepositData,
): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const deposit: DepositRecord = await lockDeposit(creditorId, depositId, session);
    if (deposit.status !== "approved") throw new DepositError("NOT_APPROVED");
    await DepositModel.updateOne(
      { _id: deposit._id },
      {
        $set: {
          status: "voided",
          reviewReason: reason,
          reviewedBy: new Types.ObjectId(creditorId),
          reviewedAt: new Date(),
        },
      },
      { session },
    );
    await recordDepositEvent(
      {
        actorId: creditorId,
        action: "deposit.voided",
        depositId: deposit._id,
        meta: { accountId: deposit.accountId, amount: deposit.amount, reason },
      },
      session,
    );
  });
}
