import { MAX_PAST_MONTHS } from "@/features/accounts/constants";
import { DomainError } from "@/lib/domain-error";

const ERRORS = {
  NOT_FOUND: { message: "Esa cuenta ya no existe." },
  ARCHIVED: { message: "La cuenta está archivada. Reactívala para hacer cambios." },
  WRONG_TYPE: { message: "Esa operación no aplica a este tipo de cuenta." },
  HAS_MOVEMENTS: { message: "La cuenta ya tiene movimientos. Archívala en vez de eliminarla." },
  DEBTOR_UNAVAILABLE: { message: "Uno de los deudores ya no está disponible. Recarga la página." },
  DEBTOR_REPEATED: { message: "Ese deudor ya está en la cuenta.", field: "loan.userId" },
  PARTICIPANT_NOT_FOUND: { message: "Ese deudor ya no está en la cuenta." },
  CHARGE_NOT_FOUND: { message: "Ese cargo ya se anuló o no existe." },
  PERIOD_TOO_OLD: { message: `Elige un mes de los últimos ${MAX_PAST_MONTHS / 12} años.`, field: "billing.firstPeriod" },
  SPLIT_CHANGED: { message: "El reparto de la cuenta cambió. Recarga la página." },
  NOTHING_TO_REPLAN: { message: "El préstamo ya está pagado: no quedan cuotas por cambiar." },
  TOO_MANY_INSTALLMENTS: {
    message: "Son demasiadas cuotas para el saldo restante.",
    field: "installments",
  },
  PLAN_TOO_EARLY: {
    message: "Debe ser igual o posterior a la última cuota con abonos.",
    field: "firstDueDate",
  },
} as const satisfies Record<string, { message: string; field?: string }>;

export type AccountErrorCode = keyof typeof ERRORS;

export class AccountError extends DomainError {
  readonly code: AccountErrorCode;
  override readonly field?: string;

  constructor(code: AccountErrorCode) {
    const { message, field }: { message: string; field?: string } = ERRORS[code];
    super(message);
    this.name = "AccountError";
    this.code = code;
    this.field = field;
  }
}
