export const DEPOSIT_METHODS = ["screenshot", "manual"] as const;
export type DepositMethod = (typeof DEPOSIT_METHODS)[number];

export const DEPOSIT_STATUSES = ["pending", "approved", "rejected", "voided"] as const;
export type DepositStatus = (typeof DEPOSIT_STATUSES)[number];

export const SUBMITTERS = ["creditor", "debtor", "link"] as const;
export type Submitter = (typeof SUBMITTERS)[number];

export const FILE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export type FileMimeType = (typeof FILE_MIME_TYPES)[number];

export const FILE_EXTENSIONS: Record<FileMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/** Vercel corta el cuerpo de la petición en 4.5 MB; lo demás del formulario cabe en la diferencia. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_BODY_BYTES = MAX_FILE_BYTES + 64 * 1024;

export const DEPOSIT_METHOD_LABELS: Record<DepositMethod, string> = {
  screenshot: "Subir comprobante",
  manual: "Ingresar a mano",
};

export const DEPOSIT_STATUS_LABELS: Record<DepositStatus, string> = {
  pending: "Pendiente",
  approved: "Aprobado",
  rejected: "Rechazado",
  voided: "Anulado",
};

/** Sugerencias del campo; se puede escribir otro. */
export const BANKS: readonly string[] = [
  "Banco Industrial",
  "Banrural",
  "BAC Credomatic",
  "Banco G&T Continental",
  "Bantrab",
  "BAM",
  "Banco Promerica",
  "Interbanco",
  "CHN",
  "Ficohsa",
  "Vivibanco",
];

/** Tope de depósitos en el estado de cuenta de un deudor. */
export const STATEMENT_DEPOSITS = 100;
