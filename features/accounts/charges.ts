import "server-only";
import { Types, type ClientSession } from "mongoose";
import { duePeriods, splitExpense, sum, type SplitResult } from "@/features/accounts/rules";
import {
  addMonths,
  dateInPeriod,
  formatPeriod,
  fromIsoDate,
  periodOf,
  toIsoDate,
  type IsoDate,
  type Period,
} from "@/lib/dates";
import { withTransaction, connectDb } from "@/lib/db";
import { ChargeModel } from "@/models/charge";
import { ParticipantModel, type ParticipantRecord } from "@/models/participant";
import {
  SharedAccountModel,
  type Billing,
  type ExpenseAccountRecord,
  type SharedAccountRecord,
} from "@/models/shared-account";

export interface ChargePart {
  participantId: Types.ObjectId;
  amount: number;
}

interface ChargeGroupInput {
  accountId: Types.ObjectId;
  concept: string;
  dueDate?: IsoDate;
  period?: Period;
  /** Total del gasto. Sin él, es la suma de las partes. */
  total?: number;
  parts: readonly ChargePart[];
}

/** Un documento por deudor, unidos por `groupId`. Devuelve cuántos creó. */
export async function insertChargeGroup(
  { accountId, concept, dueDate, period, total, parts }: ChargeGroupInput,
  session: ClientSession,
): Promise<number> {
  const groupId: Types.ObjectId = new Types.ObjectId();
  const expenseTotal: number =
    total ?? sum(parts.map(({ amount }: ChargePart): number => amount));
  // Al repartir muy pocos centavos, a alguien le puede tocar cero.
  const charges: object[] = parts
    .filter(({ amount }: ChargePart): boolean => amount > 0)
    .map(({ participantId, amount }: ChargePart): object => ({
      accountId,
      participantId,
      groupId,
      concept,
      period,
      amount,
      expenseTotal,
      dueDate: dueDate ? fromIsoDate(dueDate) : undefined,
    }));
  await ChargeModel.insertMany(charges, { session });
  return charges.length;
}

export function activeParticipants(
  accountId: Types.ObjectId,
  session: ClientSession,
): Promise<ParticipantRecord[]> {
  return ParticipantModel.find({ accountId, status: "active" })
    .sort({ position: 1 })
    .session(session)
    .lean<ParticipantRecord[]>();
}

export function partsFor(
  { split, includesCreditor }: Pick<ExpenseAccountRecord, "split" | "includesCreditor">,
  total: number,
  participants: readonly ParticipantRecord[],
): ChargePart[] {
  const { debtors }: SplitResult = splitExpense(total, {
    split,
    includesCreditor,
    shares: participants.map(({ share }: ParticipantRecord): number => share ?? 0),
  });
  return participants.map(
    ({ _id }: ParticipantRecord, index: number): ChargePart => ({
      participantId: _id,
      amount: debtors[index] ?? 0,
    }),
  );
}

/** Genera los meses pendientes de una cuenta y avanza `nextPeriod` en la misma transacción. */
export async function generateAccountCharges(
  accountId: Types.ObjectId,
  today: IsoDate,
  session: ClientSession,
): Promise<number> {
  const account: SharedAccountRecord | null = await SharedAccountModel.findOne({
    _id: accountId,
    status: "active",
  })
    .session(session)
    .lean<SharedAccountRecord>();
  if (account?.type !== "expense" || account.billing.type !== "monthly") return 0;

  const { day, amount, nextPeriod }: Extract<Billing, { type: "monthly" }> = account.billing;
  const periods: Period[] = duePeriods(nextPeriod, day, today);
  const lastPeriod: Period | undefined = periods.at(-1);
  if (!lastPeriod) return 0;

  // Escribir la cuenta hace que dos ejecuciones simultáneas choquen: la segunda se repite y ya
  // encuentra el mes avanzado. Un mes anulado tampoco se vuelve a generar.
  await SharedAccountModel.updateOne(
    { _id: accountId },
    { $set: { "billing.nextPeriod": addMonths(lastPeriod, 1) } },
    { session },
  );
  const parts: ChargePart[] = partsFor(
    account,
    amount,
    await activeParticipants(accountId, session),
  );
  let created: number = 0;
  for (const period of periods) {
    created += await insertChargeGroup(
      {
        accountId,
        concept: formatPeriod(period),
        period,
        dueDate: dateInPeriod(period, day),
        total: amount,
        parts,
      },
      session,
    );
  }
  return created;
}

export interface MonthlyRunResult {
  accounts: number;
  charges: number;
  failed: number;
}

/** Tarea diaria. Una cuenta que falla no detiene a las demás y se reintenta al día siguiente. */
export async function generateMonthlyCharges(
  today: IsoDate = toIsoDate(new Date()),
): Promise<MonthlyRunResult> {
  await connectDb();
  const pending: Pick<SharedAccountRecord, "_id">[] = await SharedAccountModel.find({
    status: "active",
    "billing.type": "monthly",
    "billing.nextPeriod": { $lte: periodOf(today) },
  })
    .select("_id")
    .lean<Pick<SharedAccountRecord, "_id">[]>();

  const result: MonthlyRunResult = { accounts: 0, charges: 0, failed: 0 };
  for (const { _id } of pending) {
    try {
      const created: number = await withTransaction(
        (session: ClientSession): Promise<number> => generateAccountCharges(_id, today, session),
      );
      if (created > 0) result.accounts += 1;
      result.charges += created;
    } catch (error: unknown) {
      result.failed += 1;
      console.error(`Falló la generación de cargos de la cuenta ${_id.toString()}`, error);
    }
  }
  return result;
}
