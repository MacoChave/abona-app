import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Role } from "@/features/users/constants";
import { homePathFor } from "@/lib/auth/permissions";
import { getAuth } from "@/lib/auth/server";
import type { Auth } from "@/lib/auth/options";

export interface CurrentUser {
  id: string;
  name: string;
  username: string;
  roles: Role[];
}

/** Usuario activo de la petición. Rol y estado se leen de la base en cada petición. */
export const getCurrentUser: () => Promise<CurrentUser | null> = cache(
  async (): Promise<CurrentUser | null> => {
    const requestHeaders: Headers = await headers();
    const auth: Auth = await getAuth();
    const session: Awaited<ReturnType<Auth["api"]["getSession"]>> = await auth.api.getSession({
      headers: requestHeaders,
    });
    if (!session || session.user.status !== "active") return null;
    const { id, name, username, roles }: typeof session.user = session.user;
    return { id, name, username: username ?? "", roles: roles as Role[] };
  },
);

/** Para páginas: sin sesión va a /login; con sesión y sin el rol, a su inicio. */
export async function requireUser(): Promise<CurrentUser> {
  const user: CurrentUser | null = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireRole(role: Role): Promise<CurrentUser> {
  const user: CurrentUser = await requireUser();
  if (!user.roles.includes(role)) redirect(homePathFor(user.roles));
  return user;
}

/** Para Server Actions: devuelve null en vez de redirigir. */
export async function getUserWithRole(role: Role): Promise<CurrentUser | null> {
  const user: CurrentUser | null = await getCurrentUser();
  return user?.roles.includes(role) ? user : null;
}
