import "server-only";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { APIError, betterAuth, type BetterAuthOptions, type GenericEndpointContext } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { AUTH_COLLECTIONS } from "@/lib/collections";
import type { Env } from "@/lib/env";
import { nameSchema, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/features/users/schemas";
import { activateInvitedUser, recordRegistration } from "@/features/users/service";
import { DEFAULT_ROLE } from "@/features/users/constants";
import type { Mongoose } from "mongoose";
import type { z } from "zod";

const SEVEN_DAYS_IN_SECONDS: number = 60 * 60 * 24 * 7;

/** Código que recibe la pantalla de acceso cuando la cuenta está desactivada. */
export const USER_DISABLED_CODE: string = "USER_DISABLED";

// El tipo exacto lo infiere Better Auth a partir de las opciones.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type, @typescript-eslint/explicit-module-boundary-types
export function createAuth(mongoose: Mongoose, env: Env) {
  const client: ReturnType<Mongoose["connection"]["getClient"]> = mongoose.connection.getClient();
  const google: BetterAuthOptions["socialProviders"] =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            // Desde /login solo entra quien ya tiene usuario; /registro lo pide explícitamente.
            disableImplicitSignUp: true,
            prompt: "select_account",
          },
        }
      : {};

  return betterAuth({
    appName: "Abona",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: mongodbAdapter(client.db(mongoose.connection.name), { client }),
    // Los datos del usuario solo cambian desde el módulo admin, que deja bitácora.
    disabledPaths: ["/update-user"],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }: { user: { id: string } }): Promise<void> => {
        await activateInvitedUser(user.id);
      },
    },
    socialProviders: google,
    user: {
      modelName: AUTH_COLLECTIONS.users,
      additionalFields: {
        phone: { type: "string", required: false, input: false },
        // Con input: false, lo que envíe el navegador se ignora y se usa el valor por defecto.
        roles: { type: "string[]", required: true, input: false, defaultValue: [DEFAULT_ROLE] },
        status: { type: "string", required: true, input: false, defaultValue: "active" },
      },
    },
    session: { modelName: AUTH_COLLECTIONS.sessions, expiresIn: SEVEN_DAYS_IN_SECONDS },
    account: {
      modelName: AUTH_COLLECTIONS.credentials,
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        // Permite aceptar una invitación con Google. El hook de `account` cubre el riesgo:
        // que alguien haya registrado antes un correo ajeno con su propia contraseña.
        requireLocalEmailVerified: false,
      },
    },
    verification: { modelName: AUTH_COLLECTIONS.verifications, storeIdentifier: "hashed" },
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: AUTH_COLLECTIONS.rateLimits,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/reset-password": { window: 60, max: 5 },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user: { name: string }): Promise<{ data: { name: string } }> => {
            const name: z.ZodSafeParseResult<string> = nameSchema.safeParse(user.name);
            if (!name.success) {
              throw new APIError("BAD_REQUEST", { code: "INVALID_NAME", message: "Nombre no válido" });
            }
            return { data: { name: name.data } };
          },
          after: async (user: { id: string }): Promise<void> => {
            await recordRegistration(user.id);
          },
        },
      },
      account: {
        create: {
          before: async (
            account: { userId: string; providerId: string },
            context: GenericEndpointContext | null,
          ): Promise<void> => {
            if (account.providerId === "credential" || !context) return;
            const { internalAdapter }: GenericEndpointContext["context"] = context.context;
            const [user, credential]: [{ emailVerified: boolean } | null, object | null | undefined] =
              await Promise.all([
                internalAdapter.findUserById(account.userId),
                internalAdapter.findCredentialAccount(account.userId),
              ]);
            if (credential && !user?.emailVerified) {
              throw new APIError("FORBIDDEN", {
                code: "PASSWORD_ACCOUNT_EXISTS",
                message: "Ese correo ya tiene contraseña",
              });
            }
          },
        },
      },
      session: {
        create: {
          before: async (
            session: { userId: string },
            context: GenericEndpointContext | null,
          ): Promise<void> => {
            // internalAdapter lee dentro de la transacción en la que se crea un registro nuevo.
            const user: object | null | undefined =
              await context?.context.internalAdapter.findUserById(session.userId);
            if (!user || !("status" in user) || user.status === "disabled") {
              throw new APIError("FORBIDDEN", {
                code: USER_DISABLED_CODE,
                message: "Tu usuario está desactivado",
              });
            }
          },
          after: async (session: { userId: string }): Promise<void> => {
            // Primer acceso con Google: equivale a aceptar la invitación.
            await activateInvitedUser(session.userId);
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;
