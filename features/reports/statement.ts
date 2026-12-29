import "server-only";
import { Types } from "mongoose";
import type { AccountType } from "@/features/accounts/constants";
import {
  participantBalances,
  participantNames,
  toLoanView,
  type Balance,
  type LoanView,
  type ParticipantTotals,
} from "@/features/accounts/queries";
import { listParticipantDeposits, type DepositView } from "@/features/deposits/queries";
import { canAttach, getDriveConnection, type DriveConnection } from "@/features/drive/service";
import { toIsoDate, type IsoDate } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { ChargeModel, type ChargeRecord } from "@/models/charge";
import { ParticipantModel, type ParticipantRecord } from "@/models/participant";
import { SharedAccountModel, type SharedAccountRecord } from "@/models/shared-account";
import { UserModel, type UserRecord } from "@/models/user";

export interface StatementCharge {
  id: string;
  concept: string;
  amount: number;
  dueDate: IsoDate | null;
}

/**
 * Lo que un deudor ve de una cuenta, con su usuario o con su enlace. No lleva nada de los demás
 * deudores ni la descripción, que es una nota del acreedor.
 */
export interface Statement extends Balance {
  participantId: string;
  accountName: string;
  type: AccountType;
  creditorName: string;
  debtorName: string;
  isArchived: boolean;
  canDeposit: boolean;
  canAttach: boolean;
  paid: number;
  /** Solo en préstamos. */
  loan: LoanView | null;
  /** Cargos vigentes de un gasto, del más reciente al más antiguo. */
  charges: StatementCharge[];
  deposits: DepositView[];
}

export async function getStatement(participant: ParticipantRecord): Promise<Statement | null> {
  await connectDb();
  const account: SharedAccountRecord | null = await SharedAccountModel.findById(
    participant.accountId,
  ).lean<SharedAccountRecord>();
  if (!account) return null;
  const [balances, names, creditor, drive, charges, deposits]: [
    Map<string, ParticipantTotals>,
    Map<string, string>,
    Pick<UserRecord, "name"> | null,
    DriveConnection,
    ChargeRecord[],
    DepositView[],
  ] = await Promise.all([
    participantBalances([account._id]),
    participantNames([participant]),
    UserModel.findById(account.creditorId).select("name").lean<Pick<UserRecord, "name">>(),
    getDriveConnection(account.creditorId.toString()),
    ChargeModel.find({ participantId: participant._id, voided: false })
      .sort({ _id: -1 })
      .lean<ChargeRecord[]>(),
    listParticipantDeposits(participant._id),
  ]);
  const participantId: string = participant._id.toString();
  const { balance, overdue, paid }: Pick<ParticipantTotals, "balance" | "overdue" | "paid"> = balances.get(
    participantId,
  ) ?? { balance: 0, overdue: 0, paid: 0 };
  const isArchived: boolean = account.status === "archived";
  return {
    participantId,
    accountName: account.name,
    type: account.type,
    creditorName: creditor?.name ?? "Acreedor",
    debtorName: names.get(participantId) ?? participant.displayName,
    isArchived,
    // La misma regla que aplica `createDeposit`.
    canDeposit: !isArchived && (participant.status === "active" || balance > 0),
    canAttach: canAttach(drive, {
      hasFolder: Boolean(account.driveFolderId),
      isMissing: account.driveFolderMissing ?? false,
    }),
    balance,
    overdue,
    paid,
    loan: toLoanView(participant, charges, paid),
    charges:
      account.type === "expense"
        ? charges.map(
            ({ _id, concept, amount, dueDate }: ChargeRecord): StatementCharge => ({
              id: _id.toString(),
              concept,
              amount,
              dueDate: dueDate ? toIsoDate(dueDate) : null,
            }),
          )
        : [],
    deposits,
  };
}

/** null si la cuenta no es de ese deudor. */
export async function getDebtorStatement(userId: string, participantId: string): Promise<Statement | null> {
  if (!Types.ObjectId.isValid(participantId)) return null;
  await connectDb();
  const participant: ParticipantRecord | null = await ParticipantModel.findOne({
    _id: participantId,
    userId,
  }).lean<ParticipantRecord>();
  return participant ? getStatement(participant) : null;
}
