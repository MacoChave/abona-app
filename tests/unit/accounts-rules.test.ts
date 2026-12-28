import { describe, expect, it } from "vitest";
import {
  allocatePayments,
  buildInstallments,
  closePlan,
  duePeriods,
  firstOpenPeriod,
  installmentDates,
  installmentStatus,
  nextFortnight,
  splitByPercent,
  splitEvenly,
  splitExpense,
  sum,
  type PlannedInstallment,
  type ReplanChange,
} from "@/features/accounts/rules";
import { addMonths, formatDate, formatPeriod, isIsoDate, toIsoDate } from "@/lib/dates";
import { formatMoney, formatPercent, parseHundredths, toInputAmount } from "@/lib/money";

describe("reparto", (): void => {
  it("asigna los centavos sobrantes en orden de alta", (): void => {
    expect(splitEvenly(10_000, 3)).toEqual([3334, 3333, 3333]);
    expect(splitEvenly(2, 3)).toEqual([1, 1, 0]);
  });

  it("reparte por porcentaje y conserva el total", (): void => {
    expect(splitByPercent(10_000, [5000, 3000, 2000])).toEqual([5000, 3000, 2000]);
    expect(splitByPercent(100, [3333, 3333, 3334])).toEqual([34, 33, 33]);
    expect((): number[] => splitByPercent(100, [5000, 4999])).toThrow(RangeError);
  });

  it("en monto fijo usa la parte de cada quien", (): void => {
    expect(splitExpense(0, { split: "fixed", shares: [1500, 2500], includesCreditor: false })).toEqual({
      debtors: [1500, 2500],
      creditor: 0,
    });
  });

  it("si el acreedor participa, paga su parte y va al final del orden", (): void => {
    expect(splitExpense(10_000, { split: "equal", shares: [0, 0, 0], includesCreditor: true })).toEqual({
      debtors: [2500, 2500, 2500],
      creditor: 2500,
    });
    expect(splitExpense(10_000, { split: "equal", shares: [0, 0], includesCreditor: true })).toEqual({
      debtors: [3334, 3333],
      creditor: 3333,
    });
    expect(splitExpense(10_001, { split: "percent", shares: [3000, 2000], includesCreditor: true })).toEqual({
      debtors: [3001, 2000],
      creditor: 5000,
    });
  });

  it("siempre suma exactamente el total", (): void => {
    for (let total: number = 1; total < 2_000; total += 37) {
      for (let count: number = 1; count <= 13; count += 1) {
        expect(sum(splitEvenly(total, count))).toBe(total);
        expect(sum(splitByPercent(total, splitEvenly(10_000, count)))).toBe(total);
      }
    }
    expect(sum(splitByPercent(999_999_999, [1, 3333, 6666]))).toBe(999_999_999);
  });
});

describe("cuotas", (): void => {
  it("pone los centavos sobrantes en las primeras cuotas", (): void => {
    const plan: PlannedInstallment[] = buildInstallments(100_000, {
      installments: 3,
      frequency: "monthly",
      firstDueDate: "2027-01-15",
    });
    expect(plan).toEqual([
      { installment: 1, amount: 33_334, dueDate: "2027-01-15" },
      { installment: 2, amount: 33_333, dueDate: "2027-02-15" },
      { installment: 3, amount: 33_333, dueDate: "2027-03-15" },
    ]);
  });

  it("mensual conserva el día original aunque un mes sea más corto", (): void => {
    expect(installmentDates("2026-12-31", "monthly", 4)).toEqual([
      "2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31",
    ]);
  });

  it("semanal avanza 7 días", (): void => {
    expect(installmentDates("2026-12-25", "weekly", 3)).toEqual(["2026-12-25", "2027-01-01", "2027-01-08"]);
  });

  it("quincenal son dos pagos al mes", (): void => {
    expect(installmentDates("2027-01-15", "biweekly", 5)).toEqual([
      "2027-01-15", "2027-01-30", "2027-02-15", "2027-02-28", "2027-03-15",
    ]);
    expect(installmentDates("2026-12-30", "biweekly", 4)).toEqual([
      "2026-12-30", "2027-01-15", "2027-01-30", "2027-02-15",
    ]);
    expect(installmentDates("2027-01-31", "biweekly", 4)).toEqual([
      "2027-01-31", "2027-02-15", "2027-02-28", "2027-03-15",
    ]);
    expect(installmentDates("2027-01-01", "biweekly", 3)).toEqual(["2027-01-01", "2027-01-16", "2027-02-01"]);
  });
});

describe("nextFortnight", (): void => {
  it("lleva al 15 o al 30 más cercano hacia adelante", (): void => {
    expect(
      ["2027-01-01", "2027-01-15", "2027-01-28", "2027-01-31", "2026-12-31", "2027-02-20"].map(nextFortnight),
    ).toEqual(["2027-01-15", "2027-01-15", "2027-01-30", "2027-02-15", "2027-01-15", "2027-02-28"]);
  });
});

describe("abonos y cambio de plan", (): void => {
  it("cubre primero la cuota más antigua", (): void => {
    expect(allocatePayments([100, 100, 100], 150)).toEqual([100, 50, 0]);
    expect(allocatePayments([100, 100], 500)).toEqual([100, 100]);
  });

  it("calcula el estado de cada cuota", (): void => {
    expect(installmentStatus(100, 100, "2027-01-01", "2027-02-01")).toBe("paid");
    expect(installmentStatus(100, 40, "2027-01-01", "2027-02-01")).toBe("overdue");
    expect(installmentStatus(100, 40, "2027-02-01", "2027-02-01")).toBe("partial");
    expect(installmentStatus(100, 0, "2027-02-01", "2027-02-01")).toBe("pending");
  });

  it("anula las cuotas sin pagos y conserva lo abonado en la parcial", (): void => {
    const change: ReplanChange<{ id: number; amount: number }> = closePlan(
      [
        { id: 1, amount: 100 },
        { id: 2, amount: 100 },
        { id: 3, amount: 100 },
      ],
      130,
    );
    expect(change).toEqual({
      toVoid: [{ id: 3, amount: 100 }],
      toReduce: { item: { id: 2, amount: 100 }, amount: 30 },
      remaining: 170,
    });
  });
});

describe("meses por cobrar", (): void => {
  it("empieza en el primer mes cuyo día no ha pasado", (): void => {
    expect(firstOpenPeriod(28, "2026-12-28")).toBe("2026-12");
    expect(firstOpenPeriod(5, "2026-12-28")).toBe("2027-01");
  });

  it("recupera los meses que la tarea se saltó", (): void => {
    expect(duePeriods("2026-11", 31, "2027-01-30")).toEqual(["2026-11", "2026-12"]);
    expect(duePeriods("2027-02", 31, "2027-02-28")).toEqual(["2027-02"]);
    expect(duePeriods("2027-02", 1, "2027-01-31")).toEqual([]);
  });
});

describe("montos", (): void => {
  it("lee cantidades sin errores de redondeo", (): void => {
    expect(parseHundredths("1,234.5")).toBe(123_450);
    expect(parseHundredths("0.29")).toBe(29);
    expect(parseHundredths("1.005")).toBeNull();
    expect(parseHundredths("1,5")).toBeNull();
    expect(parseHundredths("-3")).toBeNull();
    expect(parseHundredths("")).toBeNull();
  });

  it("da formato en quetzales", (): void => {
    expect(formatMoney(123_450)).toBe("Q1,234.50");
    expect(formatMoney(-5)).toBe("-Q0.05");
    expect(toInputAmount(123_405)).toBe("1234.05");
    expect(formatPercent(3334)).toBe("33.34%");
  });
});

describe("fechas", (): void => {
  it("usa el día de Guatemala", (): void => {
    expect(toIsoDate(new Date("2027-01-01T05:59:00Z"))).toBe("2026-12-31");
    expect(toIsoDate(new Date("2027-01-01T06:00:00Z"))).toBe("2027-01-01");
  });

  it("rechaza fechas que no existen", (): void => {
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("28/12/2026")).toBe(false);
  });

  it("cambia de año y da formato", (): void => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(formatPeriod("2027-01")).toBe("Enero de 2027");
    expect(formatDate("2027-01-05")).toContain("2027");
  });
});
