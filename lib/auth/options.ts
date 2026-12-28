import "server-only";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { APIError, betterAuth, type BetterAuthOptions } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { AUTH_COLLECTIONS } from "@/lib/collections";
import type { Env } from "@/lib/env";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/features/users/schemas";
import { activateInvitedUser, findUserStatus } from "@/features/users/service";
import type { UserStatus } from "@/features/users/constants";
import type { Mongoose } from "mongoose";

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
            // Solo entran personas que el admin ya invitó.
            disableSignUp: true,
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
      disableSignUp: true,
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
        roles: { type: "string[]", required: true, input: false },
        status: { type: "string", required: true, input: false },
      },
    },
    session: { modelName: AUTH_COLLECTIONS.sessions, expiresIn: SEVEN_DAYS_IN_SECONDS },
    account: {
      modelName: AUTH_COLLECTIONS.credentials,
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        // Seguro porque no hay registro abierto: el correo lo escribió un admin, y
        // Better Auth exige además que Google lo entregue como verificado.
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
        "/reset-password": { window: 60, max: 5 },
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session: { userId: string }): Promise<void> => {
            const status: UserStatus | undefined = await findUserStatus(session.userId);
            if (!status || status === "disabled") {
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
