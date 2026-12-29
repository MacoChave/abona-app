export const ACCOUNT_TYPES = ["expense", "loan"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_STATUSES = ["active", "archived"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const BILLING_TYPES = ["once", "monthly"] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

export const SPLIT_TYPES = ["equal", "fixed", "percent"] as const;
export type SplitType = (typeof SPLIT_TYPES)[number];

export const FREQUENCIES = ["weekly", "biweekly", "monthly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const PARTICIPANT_STATUSES = ["active", "removed"] as const;
export type ParticipantStatus = (typeof PARTICIPANT_STATUSES)[number];

export type InstallmentStatus = "paid" | "partial" | "pending" | "overdue";

/** 100% en puntos base. */
export const FULL_PERCENT = 10_000;
export const MAX_INSTALLMENTS = 260;
export const MAX_PARTICIPANTS = 100;
/** Hasta cuántos meses atrás puede empezar un gasto mensual. */
export const MAX_PAST_MONTHS = 60;

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  expense: "Gasto compartido",
  loan: "Préstamo a cuotas",
};

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  active: "Activas",
  archived: "Archivadas",
};

export const BILLING_LABELS: Record<BillingType, string> = {
  once: "Una sola vez",
  monthly: "Cada mes",
};

export const SPLIT_LABELS: Record<SplitType, string> = {
  equal: "Partes iguales",
  fixed: "Monto fijo",
  percent: "Porcentaje",
};

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  weekly: "Semanal",
  biweekly: "Quincenal",
  monthly: "Mensual",
};

export const INSTALLMENT_STATUS_LABELS: Record<InstallmentStatus, string> = {
  paid: "Pagada",
  partial: "Parcial",
  pending: "Pendiente",
  overdue: "Vencida",
};
