import "server-only";
import { Types } from "mongoose";
import type { AccountStatus, AccountType } from "@/features/accounts/constants";
import {
  participantBalances,
  participantNames,
  toLoanView,
  totalOwed,
  type Balance,
  type InstallmentView,
  type LoanView,
  type ParticipantTotals,
} from "@/features/accounts/queries";
import { sum } from "@/features/accounts/rules";
import { addMonths, fromIsoDate, periodOf, toIsoDate, type Period } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { ChargeModel, type ChargeRecord } from "@/models/charge";
import { DepositModel } from "@/models/deposit";
import { ParticipantModel, type ParticipantRecord } from "@/models/participant";
import { SharedAccountModel, type SharedAccountRecord } from "@/models/shared-account";

/** Un deudor en una cuenta: la fila del CSV y la base del resumen. */
export interface PortfolioRow extends Balance {
  participantId: string;
  accountId: string;
  accountName: string;
  type: AccountType;
  accountStatus: AccountStatus;
  debtorName: string;
  isActive: boolean;
  charged: number;
  paid: number;
  loan: LoanView | null;
}

/** Todos los deudores del acreedor, por cuenta y en orden de alta. */
export async function listPortfolio(creditorId: string, status?: AccountStatus): Promise<PortfolioRow[]> {
  await connectDb();
  const accounts: SharedAccountRecord[] = await SharedAccountModel.find({
    creditorId,
    ...(status ? { status } : {}),
  })
    .collation({ locale: "es", strength: 1 })
    .sort({ status: 1, name: 1, _id: 1 })
    .lean<SharedAccountRecord[]>();
  const accountIds: Types.ObjectId[] = accounts.map(({ _id }: SharedAccountRecord): Types.ObjectId => _id);
  const loanIds: Types.ObjectId[] = accounts.flatMap(({ _id, type }: SharedAccountRecord): Types.ObjectId[] =>
    type === "loan" ? [_id] : [],
  );
  const [balances, participants, installments]: [
    Map<string, ParticipantTotals>,
    ParticipantRecord[],
    ChargeRecord[],
  ] = await Promise.all([
    participantBalances(accountIds),
    ParticipantModel.find({ accountId: { $in: accountIds } })
      .sort({ position: 1 })
      .lean<ParticipantRecord[]>(),
    ChargeModel.find({ accountId: { $in: loanIds }, voided: false }).lean<ChargeRecord[]>(),
  ]);
  const names: Map<string, string> = await participantNames(participants);
  const chargesOf: Map<string, ChargeRecord[]> = Map.groupBy(
    installments,
    ({ participantId }: ChargeRecord): string => participantId.toString(),
  );

  return accounts.flatMap((account: SharedAccountRecord): PortfolioRow[] =>
    participants
      .filter(({ accountId }: ParticipantRecord): boolean => accountId.equals(account._id))
      .map((participant: ParticipantRecord): PortfolioRow => {
        const participantId: string = participant._id.toString();
        const {
          balance,
          overdue,
          charged,
          paid,
        }: Pick<ParticipantTotals, "balance" | "overdue" | "charged" | "paid"> = balances.get(participantId) ?? {
          balance: 0,
          overdue: 0,
          charged: 0,
          paid: 0,
        };
        return {
          participantId,
          accountId: account._id.toString(),
          accountName: account.name,
          type: account.type,
          accountStatus: account.status,
          debtorName: names.get(participantId) ?? participant.displayName,
          isActive: participant.status === "active",
          balance,
          overdue,
          charged,
          paid,
          loan: toLoanView(participant, chargesOf.get(participantId) ?? [], paid),
        };
      }),
  );
}

export interface AccountBalance extends Balance {
  id: string;
  name: string;
  type: AccountType;
}

export interface CreditorSummary extends Balance {
  hasAccounts: boolean;
  period: Period;
  /** Depósitos aprobados con fecha de este mes, también de cuentas archivadas. */
  collected: number;
  /** Los préstamos no llevan interés: lo que falta por pagar es capital. */
  loanBalance: number;
  overdueInstallments: number;
  /** Cuentas con saldo por cobrar, de mayor a menor. */
  accounts: AccountBalance[];
  /** Deudores con algo vencido, de mayor a menor. */
  late: PortfolioRow[];
}

function countOverdue({ loan }: PortfolioRow): number {
  return (loan?.installments ?? []).filter(({ status }: InstallmentView): boolean => status === "overdue").length;
}

async function collectedIn(creditorId: string, period: Period): Promise<number> {
  const [result]: { total: number }[] = await DepositModel.aggregate<{ total: number }>([
    {
      $match: {
        creditorId: new Types.ObjectId(creditorId),
        status: "approved",
        paidAt: { $gte: fromIsoDate(`${period}-01`), $lt: fromIsoDate(`${addMonths(period, 1)}-01`) },
      },
    },
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]);
  return result?.total ?? 0;
}

/** Resumen de las cuentas activas. */
export async function getCreditorSummary(creditorId: string): Promise<CreditorSummary> {
  await connectDb();
  const period: Period = periodOf(toIsoDate(new Date()));
  const [rows, collected]: [PortfolioRow[], number] = await Promise.all([
    listPortfolio(creditorId, "active"),
    collectedIn(creditorId, period),
  ]);
  const accounts: AccountBalance[] = [
    ...Map.groupBy(rows, ({ accountId }: PortfolioRow): string => accountId),
  ].flatMap(([id, items]: [string, PortfolioRow[]]): AccountBalance[] => {
    const [first]: PortfolioRow[] = items;
    return first ? [{ id, name: first.accountName, type: first.type, ...totalOwed(items) }] : [];
  });
  return {
    hasAccounts: rows.length > 0,
    period,
    collected,
    ...totalOwed(rows),
    loanBalance: totalOwed(rows.filter(({ type }: PortfolioRow): boolean => type === "loan")).balance,
    overdueInstallments: sum(rows.map(countOverdue)),
    accounts: accounts
      .filter(({ balance }: AccountBalance): boolean => balance > 0)
      .sort((a: AccountBalance, b: AccountBalance): number => b.balance - a.balance),
    late: rows
      .filter(({ overdue }: PortfolioRow): boolean => overdue > 0)
      .sort((a: PortfolioRow, b: PortfolioRow): number => b.overdue - a.overdue),
  };
}
