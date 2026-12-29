import type { FileMimeType } from "@/features/deposits/constants";
import type { IsoDate } from "@/lib/dates";

/** Reglas de depósitos sin base de datos ni red. */

function startsWith(bytes: Uint8Array, signature: readonly number[], offset: number = 0): boolean {
  return signature.every((byte: number, index: number): boolean => bytes[offset + index] === byte);
}

function ascii(text: string): number[] {
  return Array.from(text, (char: string): number => char.charCodeAt(0));
}

/** Tipo real según los primeros bytes. null si no es uno de los aceptados. */
export function detectFileType(bytes: Uint8Array): FileMimeType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "image/webp";
  if (startsWith(bytes, ascii("%PDF-"))) return "application/pdf";
  return null;
}

/** Sin tildes, mayúsculas, espacios ni signos. */
function normalize(text: string): string {
  return text
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Clave para comparar depósitos. undefined si falta el banco o la referencia. */
export function referenceKey(bank: string | undefined, reference: string | undefined): string | undefined {
  const bankKey: string = normalize(bank ?? "");
  const key: string = normalize(reference ?? "");
  return bankKey && key ? `${bankKey}:${key}` : undefined;
}

/** "{AAAA-MM-DD}_{deudor}_{depositoId}" con su extensión. */
export function receiptFileName(
  paidAt: IsoDate,
  debtorName: string,
  depositId: string,
  extension: string,
): string {
  const debtor: string = debtorName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${paidAt}_${debtor || "deudor"}_${depositId}.${extension}`;
}
