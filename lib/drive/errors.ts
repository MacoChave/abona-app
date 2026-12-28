import { DomainError } from "@/lib/domain-error";

const MESSAGES = {
  NOT_CONFIGURED: "Google Drive todavía no está configurado en esta aplicación.",
  DISCONNECTED: "El acreedor no tiene Google Drive conectado. Por ahora solo se aceptan depósitos manuales sin comprobante.",
  FOLDER_MISSING: "La carpeta de esta cuenta ya no está en Google Drive. Por ahora solo se aceptan depósitos manuales sin comprobante.",
  INVALID_FOLDER: "No se puede guardar en esa carpeta. Elige otra.",
  FILE_MISSING: "El comprobante ya no está en Google Drive.",
  UNAVAILABLE: "Google Drive no respondió y no se guardó nada. Vuelve a intentarlo.",
} as const satisfies Record<string, string>;

export type DriveErrorCode = keyof typeof MESSAGES;

export class DriveError extends DomainError {
  readonly code: DriveErrorCode;

  constructor(code: DriveErrorCode) {
    super(MESSAGES[code]);
    this.name = "DriveError";
    this.code = code;
  }
}
