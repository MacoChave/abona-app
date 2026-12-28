export const ROLES = ["admin", "acreedor", "deudor"] as const;
export type Role = (typeof ROLES)[number];

/** Rol de quien se registra, y el marcado de entrada cuando el admin crea un usuario. */
export const DEFAULT_ROLE: Role = "acreedor";

export const USER_STATUSES = ["invited", "active", "disabled"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  acreedor: "Acreedor",
  deudor: "Deudor",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  admin: "Gestiona usuarios. No ve montos ni comprobantes.",
  acreedor: "Lleva sus cuentas y revisa depósitos.",
  deudor: "Ve su saldo y reporta depósitos.",
};

export const STATUS_LABELS: Record<UserStatus, string> = {
  invited: "Invitado",
  active: "Activo",
  disabled: "Desactivado",
};
