import "server-only";
import { z } from "zod";

/** Secreto opcional. Vacío en .env equivale a no definirlo. */
function optionalSecret(minLength: number): z.ZodType<string | undefined, string | undefined> {
  return z
    .string()
    .refine((value) => value === "" || value.length >= minLength, `Debe tener al menos ${minLength} caracteres`)
    .transform((value) => value || undefined)
    .optional();
}

const envSchema = z.object({
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, "Debe ser una URI de MongoDB"),
  BETTER_AUTH_SECRET: z.string().min(32, "Debe tener al menos 32 caracteres"),
  BETTER_AUTH_URL: z.url(),
  // Sin él, /api/cron/charges queda cerrado.
  CRON_SECRET: optionalSecret(16),
  // Sin estos tres no se puede conectar Google Drive y solo hay depósitos sin comprobante.
  GOOGLE_CLIENT_ID: optionalSecret(1),
  GOOGLE_CLIENT_SECRET: optionalSecret(1),
  TOKEN_ENCRYPTION_KEY: optionalSecret(32),
  // Sin ella no se puede autorizar la carpeta de una cuenta. Se lee aquí, al ejecutar, y no al compilar.
  NEXT_PUBLIC_GOOGLE_PICKER_API_KEY: optionalSecret(1),
  // Contacto que muestran /privacidad y /terminos.
  CONTACT_EMAIL: z.union([z.literal("").transform((): undefined => undefined), z.email()]).optional(),
  // Sin él, los enlaces de deudor no funcionan.
  LINK_SIGNING_SECRET: optionalSecret(32),
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | undefined;

/** Se valida en el primer uso y no al importar, para que `next build` no necesite secretos. */
export function getEnv(): Env {
  if (!cachedEnv) {
    const result: z.ZodSafeParseResult<Env> = envSchema.safeParse(process.env);
    if (!result.success) {
      throw new Error(`Variables de entorno no válidas:\n${z.prettifyError(result.error)}`);
    }
    cachedEnv = result.data;
  }
  return cachedEnv;
}
