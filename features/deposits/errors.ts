import { DomainError } from "@/lib/domain-error";

const ERRORS = {
  NOT_FOUND: { message: "Ese depósito no existe.", status: 404 },
  PARTICIPANT_NOT_FOUND: { message: "No puedes registrar depósitos en esa cuenta.", status: 404 },
  ALREADY_REVIEWED: { message: "Ese depósito ya se revisó. Recarga la página.", status: 409 },
  NOT_APPROVED: { message: "Solo se anulan depósitos aprobados. Recarga la página.", status: 409 },
  DUPLICATE: {
    message: "Ya hay un depósito con el mismo comprobante o con el mismo banco y referencia.",
    status: 409,
  },
  FILE_TYPE: { message: "Sube una imagen JPG, PNG o WebP, o un PDF.", status: 400, field: "file" },
  FILE_SIZE: { message: "El archivo pesa más de 4 MB.", status: 413, field: "file" },
} as const satisfies Record<string, { message: string; status: number; field?: string }>;

export type DepositErrorCode = keyof typeof ERRORS;

export class DepositError extends DomainError {
  readonly code: DepositErrorCode;
  override readonly field?: string;
  /** Código HTTP para las rutas de la API. */
  readonly status: number;

  constructor(code: DepositErrorCode) {
    const { message, status, field }: { message: string; status: number; field?: string } = ERRORS[code];
    super(message);
    this.name = "DepositError";
    this.code = code;
    this.status = status;
    this.field = field;
  }
}
