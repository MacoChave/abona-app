interface AuthErrorLike {
  code?: string;
  status?: number;
}

const DISABLED_MESSAGE: string = "Tu usuario está desactivado. Habla con el administrador.";

const MESSAGES_BY_CODE: Record<string, string> = {
  INVALID_USERNAME_OR_PASSWORD: "El usuario o la contraseña no coinciden.",
  USER_DISABLED: DISABLED_MESSAGE,
  INVALID_TOKEN: "Este enlace ya se usó o venció. Pide uno nuevo al administrador.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    "Ya hay un usuario con ese correo. Inicia sesión o usa el enlace de tu invitación.",
  USERNAME_IS_ALREADY_TAKEN: "Ese usuario ya está en uso. Elige otro.",
  INVALID_USERNAME: "Usa de 3 a 30 letras sin tilde, números, punto o guion bajo.",
  INVALID_EMAIL: "Escribe un correo válido.",
  INVALID_PHONE: "Escribe un teléfono válido, por ejemplo 5555 1234.",
  INVALID_NAME: "Escribe un nombre de 2 a 80 caracteres.",
};

export function getAuthErrorMessage(error: AuthErrorLike): string {
  if (error.status === 429) return "Demasiados intentos. Espera un minuto y vuelve a probar.";
  return MESSAGES_BY_CODE[error.code ?? ""] ?? "No se pudo completar. Vuelve a intentarlo.";
}
