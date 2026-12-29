import { DomainError } from "@/lib/domain-error";

const MESSAGES = {
  NOT_CONFIGURED: "Google Drive todavía no está configurado en esta aplicación.",
  DISCONNECTED: "El acreedor no tiene Google Drive conectado. Por ahora solo se aceptan depósitos manuales sin comprobante.",
  FOLDER_MISSING: "La carpeta de esta cuenta ya no está en Google Drive. Por ahora solo se aceptan depósitos manuales sin comprobante.",
  NO_FOLDER: "Esta cuenta todavía no tiene carpeta de Google Drive. Por ahora solo se aceptan depósitos manuales sin comprobante.",
  INVALID_FOLDER: "No encontramos esa carpeta en tu Google Drive.",
  NOT_OWN_FOLDER: "Esa carpeta no es de tu Google Drive. Usa una que hayas creado con tu cuenta conectada.",
  FOLDER_IN_USE: "Otra de tus cuentas ya usa esa carpeta. Cada cuenta necesita la suya.",
  FILE_MISSING: "El comprobante ya no está en Google Drive.",
  UNAVAILABLE: "Google Drive no respondió y no se guardó nada. Vuelve a intentarlo.",
} as const satisfies Record<string, string>;

export type DriveErrorCode = keyof typeof MESSAGES;

/** Errores del enlace que escribió la persona. */
const FOLDER_FIELD_CODES: readonly DriveErrorCode[] = ["INVALID_FOLDER", "NOT_OWN_FOLDER", "FOLDER_IN_USE"];

export class DriveError extends DomainError {
  readonly code: DriveErrorCode;
  declare readonly field?: string;

  constructor(code: DriveErrorCode) {
    super(MESSAGES[code]);
    this.name = "DriveError";
    this.code = code;
    if (FOLDER_FIELD_CODES.includes(code)) this.field = "link";
  }
}
