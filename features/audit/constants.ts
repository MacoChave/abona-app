export const AUDIT_ACTIONS = [
  "user.registered",
  "user.invited",
  "user.debtor_added",
  "user.updated",
  "user.activated",
  "user.enabled",
  "user.disabled",
  "user.access_link_created",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  "user.registered": "Se registró",
  "user.invited": "Invitó a",
  "user.debtor_added": "Agregó como deudor a",
  "user.updated": "Editó a",
  "user.activated": "Aceptó la invitación",
  "user.enabled": "Activó a",
  "user.disabled": "Desactivó a",
  "user.access_link_created": "Generó un enlace de acceso para",
};

/** Cambios en cuentas en común. No se muestran al admin, que no ve montos ni cuentas. */
export const ACCOUNT_AUDIT_ACTIONS = [
  "account.created",
  "account.updated",
  "account.archived",
  "account.restored",
  "account.deleted",
  "account.debtors_updated",
  "account.debtor_removed",
  "account.plan_changed",
  "account.charge_created",
  "account.charge_voided",
  "account.folder_changed",
  "account.link_rotated",
  "account.link_enabled",
  "account.link_disabled",
] as const;
export type AccountAuditAction = (typeof ACCOUNT_AUDIT_ACTIONS)[number];

/** Depósitos. Tampoco se muestran al admin. */
export const DEPOSIT_AUDIT_ACTIONS = [
  "deposit.created",
  "deposit.approved",
  "deposit.rejected",
  "deposit.voided",
] as const;
export type DepositAuditAction = (typeof DEPOSIT_AUDIT_ACTIONS)[number];
