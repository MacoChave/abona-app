import "server-only";
import { z } from "zod";

const envSchema = z.object({
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, "Debe ser una URI de MongoDB"),
  BETTER_AUTH_SECRET: z.string().min(32, "Debe tener al menos 32 caracteres"),
  BETTER_AUTH_URL: z.url(),
  // Sin él, /api/cron/charges queda cerrado. Vacío en .env equivale a no definirlo.
  CRON_SECRET: z.union([z.literal("").transform(() => undefined), z.string().min(16, "Debe tener al menos 16 caracteres")]).optional(),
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
