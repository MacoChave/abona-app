/** Nombres físicos de las colecciones que administra Better Auth. */
export const AUTH_COLLECTIONS = {
  users: "users",
  sessions: "sessions",
  // "accounts" se evita para no confundirlo con las cuentas en común del dominio.
  credentials: "authaccounts",
  verifications: "verifications",
  rateLimits: "ratelimits",
} as const;
