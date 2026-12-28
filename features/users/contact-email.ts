/**
 * Better Auth exige un correo único por usuario. Quien no da uno recibe este marcador,
 * que se guarda en la base y nunca se muestra.
 */
export const NO_EMAIL_DOMAIN: string = "sin-correo.invalid";

export function placeholderEmail(): string {
  return `${crypto.randomUUID()}@${NO_EMAIL_DOMAIN}`;
}

export function isPlaceholderEmail(email: string): boolean {
  return email.toLowerCase().endsWith(`@${NO_EMAIL_DOMAIN}`);
}

/** El correo que la persona dio, o null si no dio ninguno. */
export function contactEmail(email: string): string | null {
  return isPlaceholderEmail(email) ? null : email;
}
