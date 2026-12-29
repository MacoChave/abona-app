import "server-only";
import { Types, type QueryFilter } from "mongoose";
import type { AccountType } from "@/features/accounts/constants";
import {
  participantBalances,
  participantNames,
  toLoanView,
  type Balance,
  type LoanView,
  type ParticipantTotals,
} from "@/features/accounts/queries";
import {
  STATEMENT_DEPOSITS,
  type DepositStatus,
  type FileMimeType,
  type Submitter,
} from "@/features/deposits/constants";
import { DepositError } from "@/features/deposits/errors";
import type { ListDepositsFilters } from "@/features/deposits/schemas";
import { duplicateConditions } from "@/features/deposits/service";
import {
  canAttach,
  getAccessToken,
  getDriveConnection,
  type DriveConnection,
} from "@/features/drive/service";
import { toIsoDate, type IsoDate } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { downloadFile } from "@/lib/drive/client";
import { ChargeModel, type ChargeRecord } from "@/models/charge";
import { DepositModel, type DepositFile, type DepositRecord } from "@/models/deposit";
import { ParticipantModel, type ParticipantRecord } from "@/models/participant";
import { SharedAccountModel, type SharedAccountRecord } from "@/models/shared-account";
import { UserModel, type UserRecord } from "@/models/user";

export const DEPOSITS_PAGE_SIZE: number = 20;
const RECENT_DEPOSITS: number = 5;

export interface DepositView {
  id: string;
  accountId: string;
  accountName: string;
  debtorName: string;
  amount: number;
  paidAt: IsoDate;
  bank: string | null;
  reference: string | null;
  status: DepositStatus;
  submittedBy: Submitter;
  reason: string | null;
  file: { isImage: boolean } | null;
  /** Coincide con otro depósito vigente en banco y referencia, o en el archivo. */
  isDuplicate: boolean;
  createdAt: Date;
}

async function duplicateIds(deposits: readonly DepositRecord[]): Promise<Set<string>> {
  const live: DepositRecord[] = deposits.filter(({ status }: DepositRecord): boolean => status === "pending");
  const checks: (string | null)[] = await Promise.all(
    live.map(async ({ _id, creditorId, referenceKey, file }: DepositRecord): Promise<string | null> => {
      const conditions: QueryFilter<DepositRecord>[] = duplicateConditions(referenceKey, file?.sha256);
      if (conditions.length === 0) return null;
      const other: object | null = await DepositModel.exists({
        creditorId,
        _id: { $ne: _id },
        status: { $in: ["pending", "approved"] },
        $or: conditions,
      });
      return other ? _id.toString() : null;
    }),
  );
  return new Set(checks.filter((id: string | null): id is string => id !== null));
}

/** `forCreditor` agrega el aviso de repetidos, que puede referirse a otros deudores. */
async function toViews(deposits: readonly DepositRecord[], forCreditor: boolean): Promise<DepositView[]> {
  const [accounts, participants, duplicates]: [
    Pick<SharedAccountRecord, "_id" | "name">[],
    ParticipantRecord[],
    Set<string>,
  ] = await Promise.all([
    SharedAccountModel.find({
      _id: { $in: deposits.map(({ accountId }: DepositRecord): Types.ObjectId => accountId) },
    })
      .select("name")
      .lean<Pick<SharedAccountRecord, "_id" | "name">[]>(),
    ParticipantModel.find({
      _id: { $in: deposits.map(({ participantId }: DepositRecord): Types.ObjectId => participantId) },
    }).lean<ParticipantRecord[]>(),
    forCreditor ? duplicateIds(deposits) : new Set<string>(),
  ]);
  const debtorNames: Map<string, string> = await participantNames(participants);
  const accountNames: Map<string, string> = new Map(
    accounts.map(({ _id, name }: Pick<SharedAccountRecord, "_id" | "name">): [string, string] => [
      _id.toString(),
      name,
    ]),
  );
  return deposits.map((deposit: DepositRecord): DepositView => {
    const id: string = deposit._id.toString();
    return {
      id,
      accountId: deposit.accountId.toString(),
      accountName: accountNames.get(deposit.accountId.toString()) ?? "Cuenta",
      debtorName: debtorNames.get(deposit.participantId.toString()) ?? "Deudor",
      amount: deposit.amount,
      paidAt: toIsoDate(deposit.paidAt),
      bank: deposit.bank ?? null,
      reference: deposit.reference ?? null,
      status: deposit.status,
      submittedBy: deposit.submittedBy,
      reason: deposit.reviewReason ?? null,
      file: deposit.file ? { isImage: deposit.file.mimeType !== "application/pdf" } : null,
      isDuplicate: duplicates.has(id),
      createdAt: deposit.createdAt,
    };
  });
}

export interface DepositPage {
  deposits: DepositView[];
  total: number;
  page: number;
  pageCount: number;
  /** Nombre de la cuenta por la que se filtra. */
  accountName: string | null;
}

/** Pendientes del más antiguo al más reciente; los demás al revés. */
export async function listDeposits(
  creditorId: string,
  { estado, cuenta, pagina }: ListDepositsFilters,
): Promise<DepositPage> {
  await connectDb();
  const query: QueryFilter<DepositRecord> = {
    creditorId: new Types.ObjectId(creditorId),
    status: estado,
  };
  if (cuenta) query.accountId = new Types.ObjectId(cuenta);
  const [total, account]: [number, Pick<SharedAccountRecord, "name"> | null] = await Promise.all([
    DepositModel.countDocuments(query),
    cuenta
      ? SharedAccountModel.findOne({ _id: cuenta, creditorId })
          .select("name")
          .lean<Pick<SharedAccountRecord, "name">>()
      : null,
  ]);
  const pageCount: number = Math.max(1, Math.ceil(total / DEPOSITS_PAGE_SIZE));
  const page: number = Math.min(pagina, pageCount);
  const deposits: DepositRecord[] = await DepositModel.find(query)
    .sort({ _id: estado === "pending" ? 1 : -1 })
    .skip((page - 1) * DEPOSITS_PAGE_SIZE)
    .limit(DEPOSITS_PAGE_SIZE)
    .lean<DepositRecord[]>();
  return {
    total,
    page,
    pageCount,
    accountName: account?.name ?? null,
    deposits: await toViews(deposits, true),
  };
}

export async function countPendingDeposits(creditorId: string): Promise<number> {
  await connectDb();
  return DepositModel.countDocuments({ creditorId, status: "pending" });
}

/** Los más recientes de una cuenta, en cualquier estado. */
export async function listRecentDeposits(creditorId: string, accountId: string): Promise<DepositView[]> {
  if (!Types.ObjectId.isValid(accountId)) return [];
  await connectDb();
  const deposits: DepositRecord[] = await DepositModel.find({ creditorId, accountId })
    .sort({ _id: -1 })
    .limit(RECENT_DEPOSITS)
    .lean<DepositRecord[]>();
  return toViews(deposits, true);
}

export interface DebtorAccount extends Balance {
  participantId: string;
  name: string;
  type: AccountType;
  creditorName: string;
  /** El Drive del acreedor está listo para recibir comprobantes. */
  canAttach: boolean;
  /** Solo en préstamos. */
  loan: LoanView | null;
}

/** Cuentas activas del deudor. Si ya salió de una, solo aparece mientras deba. */
export async function listDebtorAccounts(userId: string): Promise<DebtorAccount[]> {
  await connectDb();
  const participants: ParticipantRecord[] = await ParticipantModel.find({ userId }).lean<ParticipantRecord[]>();
  const accounts: SharedAccountRecord[] = await SharedAccountModel.find({
    _id: { $in: participants.map(({ accountId }: ParticipantRecord): Types.ObjectId => accountId) },
    status: "active",
  })
    .collation({ locale: "es", strength: 1 })
    .sort({ name: 1, _id: 1 })
    .lean<SharedAccountRecord[]>();
  const creditorIds: string[] = [
    ...new Set(accounts.map(({ creditorId }: SharedAccountRecord): string => creditorId.toString())),
  ];
  const [balances, creditors, connections, installments]: [
    Map<string, ParticipantTotals>,
    Pick<UserRecord, "_id" | "name">[],
    [string, DriveConnection][],
    ChargeRecord[],
  ] = await Promise.all([
    participantBalances(accounts.map(({ _id }: SharedAccountRecord): Types.ObjectId => _id)),
    UserModel.find({ _id: { $in: creditorIds } })
      .select("name")
      .lean<Pick<UserRecord, "_id" | "name">[]>(),
    Promise.all(
      creditorIds.map(async (id: string): Promise<[string, DriveConnection]> => [id, await getDriveConnection(id)]),
    ),
    ChargeModel.find({
      participantId: {
        $in: participants.flatMap(({ _id, loan }: ParticipantRecord): Types.ObjectId[] => (loan ? [_id] : [])),
      },
      voided: false,
    }).lean<ChargeRecord[]>(),
  ]);
  const drives: Map<string, DriveConnection> = new Map(connections);

  return accounts.flatMap((account: SharedAccountRecord): DebtorAccount[] => {
    const participant: ParticipantRecord | undefined = participants.find(
      ({ accountId }: ParticipantRecord): boolean => accountId.equals(account._id),
    );
    if (!participant) return [];
    const participantId: string = participant._id.toString();
    const { balance, overdue, paid }: Pick<ParticipantTotals, "balance" | "overdue" | "paid"> = balances.get(
      participantId,
    ) ?? { balance: 0, overdue: 0, paid: 0 };
    if (participant.status !== "active" && balance <= 0) return [];
    const drive: DriveConnection | undefined = drives.get(account.creditorId.toString());
    return [
      {
        participantId,
        name: account.name,
        type: account.type,
        creditorName:
          creditors.find(({ _id }: Pick<UserRecord, "_id">): boolean => _id.equals(account.creditorId))?.name ??
          "Acreedor",
        balance,
        overdue,
        canAttach: drive !== undefined && 
          canAttach(drive, {
            hasFolder: Boolean(account.driveFolderId),
            isMissing: account.driveFolderMissing ?? false,
          }),
        loan: toLoanView(participant, installments, paid),
      },
    ];
  });
}

/** Historial del deudor, del más reciente al más antiguo. */
export async function listDebtorDeposits(userId: string): Promise<DepositView[]> {
  await connectDb();
  const participants: Pick<ParticipantRecord, "_id">[] = await ParticipantModel.find({ userId })
    .select("_id")
    .lean<Pick<ParticipantRecord, "_id">[]>();
  const deposits: DepositRecord[] = await DepositModel.find({
    participantId: { $in: participants.map(({ _id }: Pick<ParticipantRecord, "_id">): Types.ObjectId => _id) },
  })
    .sort({ _id: -1 })
    .limit(DEPOSITS_PAGE_SIZE)
    .lean<DepositRecord[]>();
  return toViews(deposits, false);
}

/** Depósitos de un deudor en una cuenta, del más reciente al más antiguo. */
export async function listParticipantDeposits(participantId: Types.ObjectId): Promise<DepositView[]> {
  await connectDb();
  const deposits: DepositRecord[] = await DepositModel.find({ participantId })
    .sort({ _id: -1 })
    .limit(STATEMENT_DEPOSITS)
    .lean<DepositRecord[]>();
  return toViews(deposits, false);
}

export interface ReceiptDownload {
  body: ReadableStream<Uint8Array> | null;
  mimeType: FileMimeType;
}

async function download(
  creditorId: Types.ObjectId,
  { driveFileId, mimeType }: DepositFile,
): Promise<ReceiptDownload> {
  const { body }: Response = await downloadFile(await getAccessToken(creditorId.toString()), driveFileId);
  return { body, mimeType };
}

/** Comprobante para el acreedor de la cuenta o el deudor que pagó. Para otros, no existe. */
export async function openReceipt(
  { id, roles }: { id: string; roles: readonly string[] },
  depositId: string,
): Promise<ReceiptDownload> {
  await connectDb();
  const deposit: DepositRecord | null = Types.ObjectId.isValid(depositId)
    ? await DepositModel.findById(depositId).lean<DepositRecord>()
    : null;
  if (!deposit?.file) throw new DepositError("NOT_FOUND");
  const isCreditor: boolean = deposit.creditorId.equals(id) && roles.includes("acreedor");
  const isDebtor: boolean =
    !isCreditor &&
    roles.includes("deudor") &&
    (await ParticipantModel.exists({ _id: deposit.participantId, userId: id })) !== null;
  if (!isCreditor && !isDebtor) throw new DepositError("NOT_FOUND");
  return download(deposit.creditorId, deposit.file);
}

/** Comprobante desde el enlace de un deudor: solo los suyos en esa cuenta. */
export async function openLinkReceipt(
  participantId: Types.ObjectId,
  depositId: string,
): Promise<ReceiptDownload> {
  await connectDb();
  const deposit: DepositRecord | null = Types.ObjectId.isValid(depositId)
    ? await DepositModel.findOne({ _id: depositId, participantId }).lean<DepositRecord>()
    : null;
  if (!deposit?.file) throw new DepositError("NOT_FOUND");
  return download(deposit.creditorId, deposit.file);
}
