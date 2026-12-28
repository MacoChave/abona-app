import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { authorizationUrl, getGoogleConfig, type GoogleConfig } from "@/lib/drive/client";
import {
  DRIVE_STATE_COOKIE,
  DRIVE_STATE_PATH,
  DRIVE_STATE_SECONDS,
  stateCookieValue,
} from "@/lib/drive/state";
import { getUserWithRole, type CurrentUser } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";

/** Lleva al acreedor a Google para dar el permiso. */
export async function GET(): Promise<Response> {
  const baseUrl: string = getEnv().BETTER_AUTH_URL;
  const user: CurrentUser | null = await getUserWithRole("acreedor");
  if (!user) return Response.redirect(new URL("/login", baseUrl));
  const config: GoogleConfig | null = getGoogleConfig();
  if (!config) return Response.redirect(new URL("/acreedor/drive", baseUrl));

  const state: string = randomBytes(32).toString("base64url");
  (await cookies()).set(DRIVE_STATE_COOKIE, stateCookieValue(state, user.id), {
    httpOnly: true,
    // Google regresa con una navegación desde otro sitio, que `strict` dejaría sin cookie.
    sameSite: "lax",
    secure: baseUrl.startsWith("https:"),
    path: DRIVE_STATE_PATH,
    maxAge: DRIVE_STATE_SECONDS,
  });
  return new Response(null, { status: 302, headers: { Location: authorizationUrl(config, state) } });
}
