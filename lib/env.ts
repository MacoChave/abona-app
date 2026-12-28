import "server-only";
import { z } from "zod";

const optionalText = z.preprocess(
  (value: unknown): unknown => (value === "" ? undefined : value),
  z.string().optional(),
);

const envSchema = z
  .object({
    MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, "Debe ser una URI de MongoDB"),
    BETTER_AUTH_SECRET: z.string().min(32, "Debe tener al menos 32 caracteres"),
    BETTER_AUTH_URL: z.url(),
    GOOGLE_CLIENT_ID: optionalText,
    GOOGLE_CLIENT_SECRET: optionalText,
  })
  .refine(
    (env): boolean => Boolean(env.GOOGLE_CLIENT_ID) === Boolean(env.GOOGLE_CLIENT_SECRET),
    { message: "Define GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET juntos", path: ["GOOGLE_CLIENT_ID"] },
  );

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

export function isGoogleEnabled(): boolean {
  return Boolean(getEnv().GOOGLE_CLIENT_ID);
}
