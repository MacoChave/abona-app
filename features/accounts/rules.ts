import {
  FULL_PERCENT,
  type Frequency,
  type InstallmentStatus,
  type SplitType,
} from "@/features/accounts/constants";
import {
  addDays,
  addMonths,
  clampedDate,
  dateInPeriod,
  dateParts,
  periodOf,
  type DateParts,
  type IsoDate,
  type Period,
} from "@/lib/dates";

/** Reglas de dinero y fechas, sin base de datos. Los montos son centavos enteros. */

export function sum(amounts: readonly number[]): number {
  return amounts.reduce((total: number, amount: number): number => total + amount, 0);
}

/** Entrega los centavos que sobran uno a uno, desde el primero. */
function assignLeftover(total: number, parts: readonly number[]): number[] {
  const leftover: number = total - sum(parts);
  return parts.map((part: number, index: number): number => part + (index < leftover ? 1 : 0));
}

/** 10000 entre 3 da [3334, 3333, 3333]. */
export function splitEvenly(total: number, count: number): number[] {
  return assignLeftover(total, new Array<number>(count).fill(Math.floor(total / count)));
}

/** `shares` va en orden de alta y son puntos base que suman 100%. */
export function splitByPercent(total: number, shares: readonly number[]): number[] {
  if (sum(shares) !== FULL_PERCENT) throw new RangeError("Los porcentajes deben sumar 100%");
  return assignLeftover(
    total,
    shares.map((share: number): number => Math.floor((total * share) / FULL_PERCENT)),
  );
}

export interface SplitRule {
  split: SplitType;
  /** Una por deudor, en orden de alta: centavos si es fijo, puntos base si es porcentaje. */
  shares: readonly number[];
  /** El acreedor paga una parte, que nadie le debe. No aplica a monto fijo. */
  includesCreditor: boolean;
}

export interface SplitResult {
  debtors: number[];
  creditor: number;
}

/**
 * El acreedor va al final del orden. Con porcentaje le toca lo que falta para 100%. En monto fijo
 * cada parte es su propio monto y `total` no interviene.
 */
export function splitExpense(
  total: number,
  { split, shares, includesCreditor }: SplitRule,
): SplitResult {
  if (split === "fixed") return { debtors: [...shares], creditor: 0 };
  const parts: number[] =
    split === "equal"
      ? splitEvenly(total, shares.length + (includesCreditor ? 1 : 0))
      : splitByPercent(
          total,
          includesCreditor ? [...shares, FULL_PERCENT - sum(shares)] : shares,
        );
  return {
    debtors: parts.slice(0, shares.length),
    creditor: includesCreditor ? (parts.at(-1) ?? 0) : 0,
  };
}

/**
 * Quincenal son dos pagos al mes con 15 días entre sí (1 y 16, 15 y 30), no cada 14 días.
 * Si el mes no tiene ese día, se usa el último.
 */
function biweeklyDate(first: DateParts, index: number): IsoDate {
  const isSecondHalf: boolean = first.day > 15;
  const isMonthEnd: boolean = first.day === 31;
  const early: number = isMonthEnd ? 15 : isSecondHalf ? first.day - 15 : first.day;
  const late: number = isMonthEnd ? 31 : early + 15;
  const step: number = index + (isSecondHalf ? 1 : 0);
  return clampedDate(first.year, first.month + Math.floor(step / 2), step % 2 === 0 ? early : late);
}

/** El siguiente 15 o 30, o la misma fecha si ya lo es. En febrero, el último día. */
export function nextFortnight(date: IsoDate): IsoDate {
  const { year, month, day }: DateParts = dateParts(date);
  if (day <= 15) return clampedDate(year, month, 15);
  return day <= 30 ? clampedDate(year, month, 30) : clampedDate(year, month + 1, 15);
}

export function installmentDates(
  firstDueDate: IsoDate,
  frequency: Frequency,
  count: number,
): IsoDate[] {
  const first: DateParts = dateParts(firstDueDate);
  return Array.from({ length: count }, (_: unknown, index: number): IsoDate => {
    if (frequency === "weekly") return addDays(firstDueDate, index * 7);
    if (frequency === "biweekly") return biweeklyDate(first, index);
    // Siempre desde el día original: 31 ene, 28 feb, 31 mar.
    return clampedDate(first.year, first.month + index, first.day);
  });
}

export interface PlanInput {
  installments: number;
  frequency: Frequency;
  firstDueDate: IsoDate;
}

export interface PlannedInstallment {
  installment: number;
  amount: number;
  dueDate: IsoDate;
}

/** Cuotas que suman exactamente `principal`; los centavos sobrantes van a las primeras. */
export function buildInstallments(
  principal: number,
  { installments, frequency, firstDueDate }: PlanInput,
  firstNumber: number = 1,
): PlannedInstallment[] {
  const amounts: number[] = splitEvenly(principal, installments);
  return installmentDates(firstDueDate, frequency, installments).map(
    (dueDate: IsoDate, index: number): PlannedInstallment => ({
      installment: firstNumber + index,
      amount: amounts[index] ?? 0,
      dueDate,
    }),
  );
}

/** Reparte lo abonado entre los cargos, que deben venir del más antiguo al más reciente. */
export function allocatePayments(amounts: readonly number[], paid: number): number[] {
  let remaining: number = paid;
  return amounts.map((amount: number): number => {
    const applied: number = Math.min(amount, remaining);
    remaining -= applied;
    return applied;
  });
}

export function installmentStatus(
  amount: number,
  paid: number,
  dueDate: IsoDate,
  today: IsoDate,
): InstallmentStatus {
  if (paid >= amount) return "paid";
  if (dueDate < today) return "overdue";
  return paid > 0 ? "partial" : "pending";
}

export interface ReplanChange<T> {
  /** Cuotas sin pagos. */
  toVoid: T[];
  /** Cuota parcial: se queda solo con lo abonado. */
  toReduce: { item: T; amount: number } | null;
  /** Saldo que pasa al plan nuevo. */
  remaining: number;
}

/** Qué hacer con las cuotas vigentes, de la más antigua a la más reciente, al cambiar el plan. */
export function closePlan<T extends { amount: number }>(
  installments: readonly T[],
  paid: number,
): ReplanChange<T> {
  const applied: number[] = allocatePayments(
    installments.map((item: T): number => item.amount),
    paid,
  );
  const change: ReplanChange<T> = { toVoid: [], toReduce: null, remaining: 0 };
  installments.forEach((item: T, index: number): void => {
    const itemPaid: number = applied[index] ?? 0;
    change.remaining += item.amount - itemPaid;
    if (itemPaid === 0) change.toVoid.push(item);
    else if (itemPaid < item.amount) change.toReduce = { item, amount: itemPaid };
  });
  return change;
}

/** Primer mes cuyo día de cobro todavía no pasa. */
export function firstOpenPeriod(day: number, today: IsoDate): Period {
  const current: Period = periodOf(today);
  return dateInPeriod(current, day) >= today ? current : addMonths(current, 1);
}

/** Meses por cobrar desde `nextPeriod` hasta hoy; incluye los que la tarea se haya saltado. */
export function duePeriods(nextPeriod: Period, day: number, today: IsoDate): Period[] {
  const periods: Period[] = [];
  for (
    let period: Period = nextPeriod;
    dateInPeriod(period, day) <= today;
    period = addMonths(period, 1)
  ) {
    periods.push(period);
  }
  return periods;
}
