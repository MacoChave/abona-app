/** Q9,999,999.99. Deja margen para sumar y repartir sin perder precisión. */
export const MAX_CENTS: number = 999_999_999;

const AMOUNT_PATTERN: RegExp = /^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/;

const numberFormatter: Intl.NumberFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Lee "1,234.5" como 123450 sin pasar por decimales binarios. null si no es válido. */
export function parseHundredths(text: string): number | null {
  const value: string = text.trim();
  if (!AMOUNT_PATTERN.test(value)) return null;
  const [whole = "0", fraction = ""]: string[] = value.replaceAll(",", "").split(".");
  const result: number = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(result) ? result : null;
}

/** Texto para un campo de formulario: 123450 da "1234.50". */
export function toInputAmount(hundredths: number): string {
  return `${Math.trunc(hundredths / 100)}.${String(hundredths % 100).padStart(2, "0")}`;
}

export function formatMoney(cents: number): string {
  return `${cents < 0 ? "-" : ""}Q${numberFormatter.format(Math.abs(cents) / 100)}`;
}

/** 3334 puntos base da "33.34%"; 5000 da "50%". */
export function formatPercent(basisPoints: number): string {
  return `${basisPoints / 100}%`;
}
