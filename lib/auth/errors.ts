interface AuthErrorLike {
  code?: string;
  status?: number;
}

const DISABLED_MESSAGE: string = "Tu usuario está desactivado. Habla con el administrador.";

const MESSAGES_BY_CODE: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "El correo o la contraseña no coinciden.",
  USER_DISABLED: DISABLED_MESSAGE,
  INVALID_TOKEN: "Este enlace ya se usó o venció. Pide uno nuevo al administrador.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    "Ya hay un usuario con ese correo. Inicia sesión o usa el enlace de tu invitación.",
  INVALID_NAME: "Escribe un nombre de 2 a 80 caracteres.",
  PASSWORD_ACCOUNT_EXISTS: "Ese correo ya tiene contraseña. Entra con ella en vez de con Google.",
  // Códigos que Better Auth agrega a la URL cuando falla el acceso con Google.
  signup_disabled: "Ese correo todavía no tiene cuenta. Regístrate primero.",
  access_denied: "Cancelaste el acceso con Google.",
};

export function getAuthErrorMessage(error: AuthErrorLike): string {
  if (error.status === 429) return "Demasiados intentos. Espera un minuto y vuelve a probar.";
  return MESSAGES_BY_CODE[error.code ?? ""] ?? "No se pudo completar. Vuelve a intentarlo.";
}
