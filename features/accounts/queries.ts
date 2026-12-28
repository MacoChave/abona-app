import "server-only";
import { Types, type QueryFilter } from "mongoose";
import type {
  AccountStatus,
  AccountType,
  Frequency,
  InstallmentStatus,
  SplitType,
} from "@/features/accounts/constants";
import { approvedTotals } from "@/features/accounts/payments";
import { allocatePayments, installmentStatus, sum } from "@/features/accounts/rules";
import type { ListAccountsFilters } from "@/features/accounts/schemas";
import { fromIsoDate, toIsoDate, type IsoDate, type Period } from "@/lib/dates";
import { connectDb } from "@/lib/db";
import { toSearchRegex } from "@/lib/search";
import { ChargeModel, type ChargeRecord } from "@/models/charge";
import { DepositModel } from "@/models/deposit";
import { ParticipantModel, type ParticipantRecord } from "@/models/participant";
import { SharedAccountModel, type SharedAccountRecord } from "@/models/shared-account";
import { UserModel, type UserRecord } from "@/models/user";

export const ACCOUNTS_PAGE_SIZE: number = 20;

export interface Balance {
  /** Cargos vigentes menos depósitos aprobados. Negativo es saldo a favor. */
  balance: number;
  /** Parte del saldo que ya venció. */
  overdue: number;
}

export interface AccountListItem extends Balance {
  id: string;
  name: string;
  type: AccountType;
  isMonthly: boolean;
  debtorCount: number;
}

export interface AccountPage {
  accounts: AccountListItem[];
  total: number;
  page: number;
  pageCount: number;
}

interface ChargeTotals {
  _id: Types.ObjectId;
  charged: number;
  due: number;
}

/** Saldo por deudor. Lo abonado cubre primero lo más antiguo, es decir, lo vencido. */
export async function participantBalances(
  accountIds: readonly Types.ObjectId[],
): Promise<Map<string, Balance & { accountId: string }>> {
  const startOfToday: Date = fromIsoDate(toIsoDate(new Date()));
  const participants: Pick<ParticipantRecord, "_id" | "accountId">[] = await ParticipantModel.find({
    accountId: { $in: accountIds },
  })
    .select("accountId")
    .lean<Pick<ParticipantRecord, "_id" | "accountId">[]>();
  const totals: ChargeTotals[] = await ChargeModel.aggregate<ChargeTotals>([
    { $match: { accountId: { $in: accountIds }, voided: false } },
    {
      $group: {
        _id: "$participantId",
        charged: { $sum: "$amount" },
        due: {
          $sum: {
            $cond: [
              { $and: [{ $gt: ["$dueDate", null] }, { $lt: ["$dueDate", startOfToday] }] },
              "$amount",
              0,
            ],
          },
        },
      },
    },
  ]);
  const paid: Map<string, number> = await approvedTotals(
    participants.map(({ _id }: Pick<ParticipantRecord, "_id">): Types.ObjectId => _id),
  );
  const charges: Map<string, ChargeTotals> = new Map(
    totals.map((item: ChargeTotals): [string, ChargeTotals] => [item._id.toString(), item]),
  );
  // Parte de los deudores y no de los cargos: alguien puede abonar antes del primer cargo.
  return new Map(
    participants.map(
      ({
        _id,
        accountId,
      }: Pick<ParticipantRecord, "_id" | "accountId">): [string, Balance & { accountId: string }] => {
        const id: string = _id.toString();
        const { charged, due }: Pick<ChargeTotals, "charged" | "due"> = charges.get(id) ?? {
          charged: 0,
          due: 0,
        };
        const paidTotal: number = paid.get(id) ?? 0;
        return [
          id,
          {
            accountId: accountId.toString(),
            balance: charged - paidTotal,
            overdue: Math.max(0, due - paidTotal),
          },
        ];
      },
    ),
  );
}

/** El saldo a favor de un deudor no reduce lo que deben los demás. */
function totalOwed(balances: readonly Balance[]): Balance {
  return {
    balance: sum(balances.map(({ balance }: Balance): number => Math.max(0, balance))),
    overdue: sum(balances.map(({ overdue }: Balance): number => overdue)),
  };
}

export async function listAccounts(
  creditorId: string,
  { estado, q, pagina }: ListAccountsFilters,
): Promise<AccountPage> {
  await connectDb();
  const query: QueryFilter<SharedAccountRecord> = {
    creditorId: new Types.ObjectId(creditorId),
    status: estado,
  };
  if (q) query.name = toSearchRegex(q);
  const total: number = await SharedAccountModel.countDocuments(query);
  const pageCount: number = Math.max(1, Math.ceil(total / ACCOUNTS_PAGE_SIZE));
  const page: number = Math.min(pagina, pageCount);
  const accounts: SharedAccountRecord[] = await SharedAccountModel.find(query)
    .collation({ locale: "es", strength: 1 })
    .sort({ name: 1, _id: 1 })
    .skip((page - 1) * ACCOUNTS_PAGE_SIZE)
    .limit(ACCOUNTS_PAGE_SIZE)
    .lean<SharedAccountRecord[]>();

  const ids: Types.ObjectId[] = accounts.map(({ _id }: SharedAccountRecord): Types.ObjectId => _id);
  const [balances, participants]: [
    Map<string, Balance & { accountId: string }>,
    Pick<ParticipantRecord, "accountId">[],
  ] = await Promise.all([
    participantBalances(ids),
    ParticipantModel.find({ accountId: { $in: ids }, status: "active" })
      .select("accountId")
      .lean<Pick<ParticipantRecord, "accountId">[]>(),
  ]);

  return {
    total,
    page,
    pageCount,
    accounts: accounts.map((account: SharedAccountRecord): AccountListItem => {
      const id: string = account._id.toString();
      return {
        id,
        name: account.name,
        type: account.type,
        isMonthly: account.billing?.type === "monthly",
        debtorCount: participants.filter(
          ({ accountId }: Pick<ParticipantRecord, "accountId">): boolean => accountId.equals(id),
        ).length,
        ...totalOwed(
          [...balances.values()].filter(
            (item: { accountId: string }): boolean => item.accountId === id,
          ),
        ),
      };
    }),
  };
}

export interface InstallmentView {
  id: string;
  number: number;
  amount: number;
  paid: number;
  dueDate: IsoDate;
  status: InstallmentStatus;
}

export interface LoanView {
  principal: number;
  frequency: Frequency;
  disbursedAt: IsoDate;
  installments: InstallmentView[];
}

export interface ParticipantView extends Balance {
  id: string;
  userId: string | null;
  name: string;
  isActive: boolean;
  share: number | null;
  loan: LoanView | null;
}

export interface ChargeGroupView {
  id: string;
  concept: string;
  dueDate: IsoDate | null;
  /** Lo que deben los deudores, sin la parte del acreedor. */
  total: number;
  creditorAmount: number;
  voided: boolean;
  parts: { id: string; name: string; amount: number }[];
}

export interface MonthlyView {
  day: number;
  amount: number;
  nextPeriod: Period;
}

export interface AccountDetail extends Balance {
  id: string;
  name: string;
  description: string | null;
  status: AccountStatus;
  type: AccountType;
  split: SplitType | null;
  includesCreditor: boolean;
  monthly: MonthlyView | null;
  /** Con movimientos solo se puede archivar. */
  hasMovements: boolean;
  driveFolderUrl: string | null;
  driveFolderMissing: boolean;
  participants: ParticipantView[];
  /** Cargos de un gasto, del más reciente al más antiguo. En préstamos va vacío. */
  chargeGroups: ChargeGroupView[];
}

function toInstallments(charges: readonly ChargeRecord[], paid: number): InstallmentView[] {
  const today: IsoDate = toIsoDate(new Date());
  const live: ChargeRecord[] = charges
    .filter(({ voided }: ChargeRecord): boolean => !voided)
    .sort((a: ChargeRecord, b: ChargeRecord): number => (a.installment ?? 0) - (b.installment ?? 0));
  const applied: number[] = allocatePayments(
    live.map(({ amount }: ChargeRecord): number => amount),
    paid,
  );
  return live.map((charge: ChargeRecord, index: number): InstallmentView => {
    const dueDate: IsoDate = toIsoDate(charge.dueDate ?? charge.createdAt);
    const chargePaid: number = applied[index] ?? 0;
    return {
      id: charge._id.toString(),
      number: charge.installment ?? index + 1,
      amount: charge.amount,
      paid: chargePaid,
      dueDate,
      status: installmentStatus(charge.amount, chargePaid, dueDate, today),
    };
  });
}

function toChargeGroups(
  charges: readonly ChargeRecord[],
  names: ReadonlyMap<string, string>,
): ChargeGroupView[] {
  const groups: Map<string, ChargeGroupView> = new Map();
  for (const charge of charges) {
    const id: string = charge.groupId.toString();
    const group: ChargeGroupView = groups.get(id) ?? {
      id,
      concept: charge.concept,
      dueDate: charge.dueDate ? toIsoDate(charge.dueDate) : null,
      total: 0,
      creditorAmount: charge.expenseTotal ?? 0,
      voided: charge.voided,
      parts: [],
    };
    group.total += charge.amount;
    group.creditorAmount -= charge.amount;
    group.parts.push({
      id: charge._id.toString(),
      name: names.get(charge.participantId.toString()) ?? "Deudor",
      amount: charge.amount,
    });
    groups.set(id, group);
  }
  return [...groups.values()];
}

/** null si la cuenta no existe o es de otro acreedor. */
export async function getAccountDetail(
  creditorId: string,
  accountId: string,
): Promise<AccountDetail | null> {
  if (!Types.ObjectId.isValid(accountId)) return null;
  await connectDb();
  const account: SharedAccountRecord | null = await SharedAccountModel.findOne({
    _id: accountId,
    creditorId,
  }).lean<SharedAccountRecord>();
  if (!account) return null;

  const [participants, charges, balances, anyDeposit]: [
    ParticipantRecord[],
    ChargeRecord[],
    Map<string, Balance & { accountId: string }>,
    object | null,
  ] = await Promise.all([
    ParticipantModel.find({ accountId: account._id })
      .sort({ position: 1 })
      .lean<ParticipantRecord[]>(),
    // Los ObjectId crecen con el tiempo: cargos recientes primero y sus partes en orden de alta.
    ChargeModel.find({ accountId: account._id })
      .sort({ groupId: -1, _id: 1 })
      .lean<ChargeRecord[]>(),
    participantBalances([account._id]),
    DepositModel.exists({ accountId: account._id }),
  ]);
  const ids: Types.ObjectId[] = participants.map(({ _id }: ParticipantRecord): Types.ObjectId => _id);
  const [paid, users]: [Map<string, number>, UserRecord[]] = await Promise.all([
    approvedTotals(ids),
    UserModel.find({
      _id: { $in: participants.flatMap(({ userId }: ParticipantRecord) => userId ?? []) },
    })
      .select("name")
      .lean<UserRecord[]>(),
  ]);
  const userNames: Map<string, string> = new Map(
    users.map(({ _id, name }: UserRecord): [string, string] => [_id.toString(), name]),
  );

  const views: ParticipantView[] = participants.map((item: ParticipantRecord): ParticipantView => {
    const id: string = item._id.toString();
    const { balance, overdue }: Balance = balances.get(id) ?? { balance: 0, overdue: 0 };
    return {
      id,
      userId: item.userId?.toString() ?? null,
      name: userNames.get(item.userId?.toString() ?? "") ?? item.displayName,
      isActive: item.status === "active",
      balance,
      overdue,
      share: item.share ?? null,
      loan: item.loan
        ? {
            principal: item.loan.principal,
            frequency: item.loan.frequency,
            disbursedAt: toIsoDate(item.loan.disbursedAt),
            installments: toInstallments(
              charges.filter(({ participantId }: ChargeRecord): boolean =>
                participantId.equals(item._id),
              ),
              paid.get(id) ?? 0,
            ),
          }
        : null,
    };
  });

  return {
    id: account._id.toString(),
    name: account.name,
    description: account.description ?? null,
    status: account.status,
    type: account.type,
    split: account.split ?? null,
    includesCreditor: account.includesCreditor ?? false,
    monthly:
      account.billing?.type === "monthly"
        ? {
            day: account.billing.day,
            amount: account.billing.amount,
            nextPeriod: account.billing.nextPeriod,
          }
        : null,
    hasMovements: charges.length > 0 || anyDeposit !== null,
    driveFolderUrl: account.driveFolderUrl ?? null,
    driveFolderMissing: account.driveFolderMissing ?? false,
    ...totalOwed(views),
    // Quien salió solo se muestra si todavía tiene saldo.
    participants: views.filter(
      ({ isActive, balance }: ParticipantView): boolean => isActive || balance !== 0,
    ),
    chargeGroups:
      account.type === "expense"
        ? toChargeGroups(
            charges,
            new Map(views.map(({ id, name }: ParticipantView): [string, string] => [id, name])),
          )
        : [],
  };
}
