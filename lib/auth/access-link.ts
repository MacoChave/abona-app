import "server-only";
import { randomBytes } from "node:crypto";
import type { UserStatus } from "@/features/users/constants";
import { getAuth } from "@/lib/auth/server";
import type { Auth } from "@/lib/auth/options";
import { getEnv } from "@/lib/env";
import { UserModel, type UserRecord } from "@/models/user";

const HOUR_IN_MS: number = 60 * 60 * 1000;
const INVITATION_TTL_MS: number = 7 * 24 * HOUR_IN_MS;
const RESET_TTL_MS: number = 24 * HOUR_IN_MS;

/** Identificador que consume el endpoint /reset-password de Better Auth. */
const TOKEN_PREFIX: string = "reset-password:";

export interface AccessLink {
  url: string;
  expiresAt: string;
}

export interface AccessLinkOwner {
  name: string;
  username: string;
  isInvitation: boolean;
}

type AuthContext = Awaited<Auth["$context"]>;

/** Crea el enlace de un solo uso con el que la persona define su contraseña. */
export async function createAccessLink(userId: string, status: UserStatus): Promise<AccessLink> {
  const auth: Auth = await getAuth();
  const context: AuthContext = await auth.$context;
  const token: string = randomBytes(32).toString("base64url");
  const ttl: number = status === "invited" ? INVITATION_TTL_MS : RESET_TTL_MS;
  const expiresAt: Date = new Date(Date.now() + ttl);

  await context.internalAdapter.createVerificationValue({
    identifier: `${TOKEN_PREFIX}${token}`,
    value: userId,
    expiresAt,
  });
  return {
    url: new URL(`/acceso/${token}`, getEnv().BETTER_AUTH_URL).toString(),
    expiresAt: expiresAt.toISOString(),
  };
}

export async function findAccessLinkOwner(token: string): Promise<AccessLinkOwner | null> {
  const auth: Auth = await getAuth();
  const context: AuthContext = await auth.$context;
  const verification: { value: string; expiresAt: Date } | null | undefined =
    await context.internalAdapter.findVerificationValue(`${TOKEN_PREFIX}${token}`);
  if (!verification || verification.expiresAt <= new Date()) return null;

  const user: UserRecord | null = await UserModel.findById(verification.value).lean<UserRecord>();
  if (!user || user.status === "disabled") return null;
  return { name: user.name, username: user.username, isInvitation: user.status === "invited" };
}
