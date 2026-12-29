import { BANKS } from "@/features/deposits/constants";
import { isIsoDate } from "@/lib/dates";
import type { IsoDate } from "@/lib/dates";
import { MAX_CENTS, parseHundredths } from "@/lib/money";

/**
 * Datos que el OCR logra leer de un comprobante. Un dato dudoso o ambiguo no aparece:
 * es mejor un campo vacío que uno equivocado.
 */
export interface ReceiptData {
  /** Monto en centavos. */
  amount?: number;
  paidAt?: IsoDate;
  bank?: string;
  reference?: string;
}

/** Texto con el que el OCR devuelve el comprobante; las líneas en blanco se ignoran. */
const HEADER_LINE_COUNT: number = 4;
const MAX_REFERENCE_LENGTH: number = 60;

/** Bancos que se reconocen por el encabezado (el que emitió el comprobante). */
const BANK_PATTERNS: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: "Banrural", pattern: /\bbanrural\b/ },
  { name: "Banco Promerica", pattern: /\bpromerica\b/ },
  { name: "BAC Credomatic", pattern: /\bbac\b|\bcredomatic\b/ },
];

/** Cantidad con céntimos: "1,000.00", "30.00", "100 00" (BAC imprime los céntimos en letra chica). */
const AMOUNT_BODY: string = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)[.,\s]\d{2}`;
/** "Q" suelto: en "GTQ 1234.00" no es moneda de Guatemala. */
const AMOUNT_TOKEN: RegExp = new RegExp(String.raw`(?<![A-Za-z])Q\s*(${AMOUNT_BODY})(?!\d)`, "i");
const BARE_AMOUNT_LINE: RegExp = new RegExp(String.raw`^Q\s*(${AMOUNT_BODY})$`, "i");
const AMOUNT_PARTS: RegExp = /^((?:\d{1,3}(?:,\d{3})+|\d+))[.,\s](\d{2})$/;
const DOLLAR_MARK: RegExp = /\$|\busd\b|d[oó]lar/i;

const MONTO_LABEL: RegExp = /^\W*monto\b/i;
/** "Monto Total" y similares no son el monto transferido. */
const MONTO_OTHER_LABEL: RegExp = /^\W*monto\s+(?:total|comisi|saldo|impuesto|iva|cargo)/i;

const NUMERIC_DATE: RegExp = /(?<!\d)(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})(?!\d)/;
/** Sin acentos y en minúsculas, como lo deja `plain`. */
const TEXT_DATE: RegExp = /(?<!\d)(\d{1,2})\s+(?:de\s+)?([a-z]+)\s+(?:de\s+)?(\d{4})(?!\d)/;
const SPANISH_MONTHS: ReadonlyMap<string, number> = new Map<string, number>([
  ["enero", 1],
  ["febrero", 2],
  ["marzo", 3],
  ["abril", 4],
  ["mayo", 5],
  ["junio", 6],
  ["julio", 7],
  ["agosto", 8],
  ["septiembre", 9],
  ["setiembre", 9],
  ["octubre", 10],
  ["noviembre", 11],
  ["diciembre", 12],
]);
const FECHA_LABEL: RegExp = /fecha/;

/** "Ref:", "Referencia", "Autorización" o "Comprobante", seguidos del número. */
const REFERENCE_LABEL: RegExp = /\b(?:ref(?:erencia)?|autorizaci[oó]n|comprobante)\b/i;
/** Prefijos como "No.", "Nro" o "Número" antes del valor. */
const REFERENCE_VALUE: RegExp = /^\W*(?:(?:no|nro|n[uú]m(?:ero)?)\b\.?\W*)?(?:de\s+)?([A-Za-z0-9][A-Za-z0-9-]{2,59})(?![A-Za-z0-9-])/i;
const REFERENCE_ALONE: RegExp = /^[A-Za-z0-9][A-Za-z0-9-]{2,59}$/;

/** Minúsculas y sin acentos, para comparar palabras. */
function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Centavos de "1,000.00" o "100 00". null si no son válidos o pasan el tope. */
function centsOf(raw: string): number | null {
  const parts: RegExpExecArray | null = AMOUNT_PARTS.exec(raw.trim());
  if (parts === null) return null;
  const whole: string = (parts[1] ?? "").replaceAll(",", "");
  const cents: number | null = parseHundredths(`${whole}.${parts[2] ?? "00"}`);
  if (cents === null || cents <= 0 || cents > MAX_CENTS) return null;
  return cents;
}

/** Monto del renglón "Monto". Solo se llena si todas las fuentes posibles dan el mismo valor. */
function readAmount(lines: readonly string[]): number | undefined {
  const values: Set<number> = new Set<number>();
  let conflict: boolean = false;

  const addFrom = (raw: string): void => {
    const cents: number | null = centsOf(raw);
    if (cents === null) conflict = true;
    else values.add(cents);
  };

  for (let index: number = 0; index < lines.length; index += 1) {
    const line: string = lines[index] ?? "";
    if (!MONTO_LABEL.test(line) || MONTO_OTHER_LABEL.test(line)) continue;

    const rest: string = line.replace(MONTO_LABEL, "");
    if (DOLLAR_MARK.test(rest)) {
      conflict = true;
      continue;
    }
    const sameLine: RegExpExecArray | null = AMOUNT_TOKEN.exec(rest);
    if (sameLine !== null) {
      addFrom(sameLine[1] ?? "");
      continue;
    }

    // El valor puede venir en la línea de abajo ("Banrural") o en la de arriba (BAC).
    for (const neighbor of [lines[index + 1], lines[index - 1]]) {
      if (neighbor === undefined) continue;
      if (DOLLAR_MARK.test(neighbor)) {
        conflict = true;
        continue;
      }
      const bare: RegExpExecArray | null = BARE_AMOUNT_LINE.exec(neighbor);
      if (bare !== null) addFrom(bare[1] ?? "");
    }
  }

  const [only]: number[] = [...values];
  if (conflict || values.size !== 1 || only === undefined) return undefined;
  return only;
}

/** Fecha del comprobante, válida y no posterior a hoy. Dos fechas distintas sin ayuda de "Fecha" son ambiguas. */
function readPaidAt(lines: readonly string[], today: IsoDate): IsoDate | undefined {
  const dated: { readonly iso: IsoDate; readonly fecha: boolean }[] = [];

  for (const line of lines) {
    const lowered: string = plain(line);
    const numeric: RegExpExecArray | null = NUMERIC_DATE.exec(line);
    const textual: RegExpExecArray | null = TEXT_DATE.exec(lowered);
    let iso: IsoDate | null = null;

    if (numeric !== null) {
      iso = buildIsoDate(numeric[3] ?? "", numeric[2] ?? "", numeric[1] ?? "");
    } else if (textual !== null) {
      const month: number | undefined = SPANISH_MONTHS.get(textual[2] ?? "");
      if (month !== undefined) iso = buildIsoDate(textual[3] ?? "", String(month), textual[1] ?? "");
    }

    if (iso === null || !isIsoDate(iso) || iso > today) continue;
    dated.push({ iso, fecha: FECHA_LABEL.test(lowered) });
  }

  const distinct: Set<IsoDate> = new Set<IsoDate>(dated.map((entry: { readonly iso: IsoDate }): IsoDate => entry.iso));
  if (distinct.size === 1) return [...distinct][0];

  const labeled: Set<IsoDate> = new Set<IsoDate>(
    dated.filter((entry: { readonly fecha: boolean }): boolean => entry.fecha).map((entry: { readonly iso: IsoDate }): IsoDate => entry.iso),
  );
  if (labeled.size === 1) return [...labeled][0];
  return undefined;
}

/** Arma 'AAAA-MM-DD' con ceros. La validez del día la revisa isIsoDate. */
function buildIsoDate(year: string, month: string, day: string): IsoDate {
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/** Banco que emitió el comprobante: se busca solo en el encabezado, nunca en el destino. */
function readBank(lines: readonly string[]): string | undefined {
  const names: Set<string> = new Set<string>();
  for (const line of lines.slice(0, HEADER_LINE_COUNT)) {
    const lowered: string = plain(line);
    for (const bank of BANK_PATTERNS) {
      if (bank.pattern.test(lowered)) names.add(bank.name);
    }
  }
  const [only]: string[] = [...names];
  if (names.size !== 1 || only === undefined) return undefined;
  return BANKS.includes(only) ? only : undefined;
}

/** Referencia o número de comprobante. Debe tener al menos un dígito. */
function readReference(lines: readonly string[]): string | undefined {
  const values: Set<string> = new Set<string>();

  for (let index: number = 0; index < lines.length; index += 1) {
    const line: string = lines[index] ?? "";
    const label: RegExpExecArray | null = REFERENCE_LABEL.exec(line);
    if (label === null) continue;

    const rest: string = line.slice(label.index + label[0].length);
    const inline: RegExpExecArray | null = REFERENCE_VALUE.exec(rest);
    if (inline !== null) {
      addReference(values, inline[1] ?? "");
      continue;
    }

    // "Ref:" puede quedar solo en su línea y el número en la siguiente.
    const next: string = lines[index + 1] ?? "";
    if (!/[A-Za-z0-9]/.test(rest) && REFERENCE_ALONE.test(next)) addReference(values, next);
  }

  const [only]: string[] = [...values];
  if (values.size !== 1 || only === undefined) return undefined;
  return only;
}

function addReference(values: Set<string>, raw: string): void {
  const value: string = raw.trim();
  if (value.length > MAX_REFERENCE_LENGTH || !/\d/.test(value)) return;
  values.add(value);
}

/**
 * Interpreta el texto que el OCR leyó de un comprobante de depósito.
 * Función pura: no toca base, red ni DOM. Los campos que no se pueden leer con seguridad no se devuelven.
 */
export function parseReceipt(text: string, today: IsoDate): ReceiptData {
  const lines: string[] = text
    .split(/\r?\n/)
    .map((line: string): string => line.replace(/\s+/g, " ").trim())
    .filter((line: string): boolean => line.length > 0);

  const result: ReceiptData = {};
  const bank: string | undefined = readBank(lines);
  const amount: number | undefined = readAmount(lines);
  const paidAt: IsoDate | undefined = readPaidAt(lines, today);
  const reference: string | undefined = readReference(lines);

  if (bank !== undefined) result.bank = bank;
  if (amount !== undefined) result.amount = amount;
  if (paidAt !== undefined) result.paidAt = paidAt;
  if (reference !== undefined) result.reference = reference;
  return result;
}
