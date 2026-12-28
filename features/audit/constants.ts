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
