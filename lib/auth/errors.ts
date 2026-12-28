interface AuthErrorLike {
  code?: string;
  status?: number;
}

const DISABLED_MESSAGE: string = "Tu usuario está desactivado. Habla con el administrador.";

const MESSAGES_BY_CODE: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "El correo o la contraseña no coinciden.",
  USER_DISABLED: DISABLED_MESSAGE,
  INVALID_TOKEN: "Este enlace ya se usó o venció. Pide uno nuevo al administrador.",
  // Códigos que Better Auth agrega a la URL cuando falla el acceso con Google.
  signup_disabled: "Ese correo no tiene invitación. Pide acceso al administrador.",
  access_denied: "Cancelaste el acceso con Google.",
};

export function getAuthErrorMessage(error: AuthErrorLike): string {
  if (error.status === 429) return "Demasiados intentos. Espera un minuto y vuelve a probar.";
  return MESSAGES_BY_CODE[error.code ?? ""] ?? "No se pudo iniciar sesión. Vuelve a intentarlo.";
}
