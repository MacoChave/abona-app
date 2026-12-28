import "server-only";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { APIError, betterAuth, type GenericEndpointContext } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { AUTH_COLLECTIONS } from "@/lib/collections";
import type { Env } from "@/lib/env";
import { isPlaceholderEmail, placeholderEmail } from "@/features/users/contact-email";
import {
  nameSchema,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  phoneSchema,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  usernameSchema,
} from "@/features/users/schemas";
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
  return betterAuth({
    appName: "Abona",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: mongodbAdapter(client.db(mongoose.connection.name), { client }),
    // Los datos del usuario solo cambian desde el módulo admin, que deja bitácora.
    // Se entra con usuario, no con correo; consultar nombres libres permitiría enumerarlos.
    disabledPaths: ["/update-user", "/sign-in/email", "/is-username-available"],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }: { user: { id: string } }): Promise<void> => {
        await activateInvitedUser(user.id);
      },
    },
    user: {
      modelName: AUTH_COLLECTIONS.users,
      additionalFields: {
        phone: { type: "string", required: false },
        // Con input: false, lo que envíe el navegador se ignora y se usa el valor por defecto.
        roles: { type: "string[]", required: true, input: false, defaultValue: [DEFAULT_ROLE] },
        status: { type: "string", required: true, input: false, defaultValue: "active" },
      },
    },
    session: { modelName: AUTH_COLLECTIONS.sessions, expiresIn: SEVEN_DAYS_IN_SECONDS },
    account: { modelName: AUTH_COLLECTIONS.credentials },
    verification: { modelName: AUTH_COLLECTIONS.verifications, storeIdentifier: "hashed" },
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: AUTH_COLLECTIONS.rateLimits,
      customRules: {
        "/sign-in/username": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/reset-password": { window: 60, max: 5 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (context: GenericEndpointContext) => {
        if (context.path !== "/sign-up/email") return;
        const body: Record<string, unknown> = (context.body ?? {}) as Record<string, unknown>;
        if (!usernameSchema.safeParse(body.username).success) {
          throw new APIError("BAD_REQUEST", { code: "INVALID_USERNAME", message: "Usuario no válido" });
        }
        const email: string = typeof body.email === "string" ? body.email.trim() : "";
        // El marcador lo pone el servidor: nadie puede elegirlo desde el navegador.
        if (isPlaceholderEmail(email)) {
          throw new APIError("BAD_REQUEST", { code: "INVALID_EMAIL", message: "Correo no válido" });
        }
        return { context: { body: { ...body, email: email || placeholderEmail() } } };
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user: {
            name: string;
            phone?: unknown;
          }): Promise<{ data: { name: string; phone?: string } }> => {
            const name: z.ZodSafeParseResult<string> = nameSchema.safeParse(user.name);
            if (!name.success) {
              throw new APIError("BAD_REQUEST", { code: "INVALID_NAME", message: "Nombre no válido" });
            }
            const phone: z.ZodSafeParseResult<string | undefined> = phoneSchema.safeParse(
              user.phone ?? undefined,
            );
            if (!phone.success) {
              throw new APIError("BAD_REQUEST", { code: "INVALID_PHONE", message: "Teléfono no válido" });
            }
            return { data: { name: name.data, phone: phone.data } };
          },
          after: async (user: { id: string }): Promise<void> => {
            await recordRegistration(user.id);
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
        },
      },
    },
    plugins: [
      username({
        displayUsername: false,
        minUsernameLength: USERNAME_MIN_LENGTH,
        maxUsernameLength: USERNAME_MAX_LENGTH,
      }),
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
