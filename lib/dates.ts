/** Fecha de calendario 'AAAA-MM-DD' y mes 'AAAA-MM', siempre en hora de Guatemala. */
export type IsoDate = string;
export type Period = string;

const TIME_ZONE: string = "America/Guatemala";

const isoFormatter: Intl.DateTimeFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dateFormatter: Intl.DateTimeFormat = new Intl.DateTimeFormat("es-GT", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});
const periodFormatter: Intl.DateTimeFormat = new Intl.DateTimeFormat("es-GT", {
  timeZone: TIME_ZONE,
  month: "long",
  year: "numeric",
});

export interface DateParts {
  year: number;
  /** 1 a 12 */
  month: number;
  day: number;
}

export function toIsoDate(date: Date): IsoDate {
  return isoFormatter.format(date);
}

/** Medianoche en Guatemala, que está en UTC-6 todo el año. */
export function fromIsoDate(date: IsoDate): Date {
  return new Date(`${date}T00:00:00-06:00`);
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date: Date = fromIsoDate(value);
  // Date acepta el 30 de febrero y lo corre a marzo.
  return !Number.isNaN(date.getTime()) && toIsoDate(date) === value;
}

export function dateParts(date: IsoDate): DateParts {
  const [year = 0, month = 0, day = 0]: number[] = date.split("-").map(Number);
  return { year, month, day };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Un día que el mes no tiene pasa al último: 31 de febrero da el 28 o 29. */
export function clampedDate(year: number, month: number, day: number): IsoDate {
  const date: Date = new Date(Date.UTC(year, month - 1, 1));
  const lastDay: number = daysInMonth(date.getUTCFullYear(), date.getUTCMonth() + 1);
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const { year, month, day }: DateParts = dateParts(date);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function periodOf(date: IsoDate): Period {
  return date.slice(0, 7);
}

export function addMonths(period: Period, months: number): Period {
  const { year, month }: DateParts = dateParts(period);
  return periodOf(clampedDate(year, month + months, 1));
}

/** Día de cobro de un mes. */
export function dateInPeriod(period: Period, day: number): IsoDate {
  const { year, month }: DateParts = dateParts(period);
  return clampedDate(year, month, day);
}

export function formatDate(date: IsoDate): string {
  return dateFormatter.format(fromIsoDate(date));
}

/** '2027-01' da "Enero de 2027". */
export function formatPeriod(period: Period): string {
  const text: string = periodFormatter.format(fromIsoDate(`${period}-01`));
  return text.charAt(0).toUpperCase() + text.slice(1);
}
