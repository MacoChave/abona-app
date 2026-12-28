"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import {
  createAccessLinkSchema,
  createUserSchema,
  setUserStatusSchema,
  updateUserSchema,
  type CreateAccessLinkInput,
  type CreateUserData,
  type CreateUserInput,
  type SetUserStatusInput,
  type UpdateUserInput,
} from "@/features/users/schemas";
import {
  createUser,
  prepareAccessReset,
  setUserStatus,
  updateUser,
  UserError,
  type UserListItem,
} from "@/features/users/service";
import { toFieldErrors, type ActionResult } from "@/lib/action-result";
import { createAccessLink, type AccessLink } from "@/lib/auth/access-link";
import { getUserWithRole, type CurrentUser } from "@/lib/auth/session";

export interface UserAccessLink extends AccessLink {
  userName: string;
  isInvitation: boolean;
}

/** Aplica a toda acción del módulo: rol admin, validación con Zod y errores previstos. */
async function runAdminAction<Schema extends z.ZodType, T>(
  schema: Schema,
  input: unknown,
  work: (actorId: string, data: z.output<Schema>) => Promise<T>,
): Promise<ActionResult<T>> {
  const admin: CurrentUser | null = await getUserWithRole("admin");
  if (!admin) return { ok: false, message: "Tu sesión terminó o no tienes permiso." };

  const parsed: z.ZodSafeParseResult<z.output<Schema>> = schema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Revisa los campos marcados.",
      fieldErrors: toFieldErrors(parsed.error),
    };
  }

  try {
    const data: T = await work(admin.id, parsed.data);
    revalidatePath("/admin", "layout");
    return { ok: true, data };
  } catch (error: unknown) {
    if (error instanceof UserError) {
      return {
        ok: false,
        message: error.message,
        fieldErrors: error.code === "EMAIL_TAKEN" ? { email: [error.message] } : undefined,
      };
    }
    console.error("Falló una acción de usuarios", error);
    return { ok: false, message: "No se pudo guardar. Vuelve a intentarlo." };
  }
}

async function issueAccessLink(user: UserListItem): Promise<UserAccessLink> {
  const link: AccessLink = await createAccessLink(user.id, user.status);
  return { ...link, userName: user.name, isInvitation: user.status === "invited" };
}

export async function createUserAction(
  input: CreateUserInput,
): Promise<ActionResult<UserAccessLink>> {
  return runAdminAction(createUserSchema, input, async (actorId: string, data: CreateUserData) =>
    issueAccessLink(await createUser(actorId, data)),
  );
}

export async function updateUserAction(
  input: UpdateUserInput,
): Promise<ActionResult<UserListItem>> {
  return runAdminAction(updateUserSchema, input, updateUser);
}

export async function setUserStatusAction(
  input: SetUserStatusInput,
): Promise<ActionResult<UserListItem>> {
  return runAdminAction(setUserStatusSchema, input, (actorId: string, data: SetUserStatusInput) =>
    setUserStatus(actorId, data.id, data.enabled),
  );
}

export async function createAccessLinkAction(
  input: CreateAccessLinkInput,
): Promise<ActionResult<UserAccessLink>> {
  return runAdminAction(createAccessLinkSchema, input, async (actorId: string, data: CreateAccessLinkInput) =>
    issueAccessLink(await prepareAccessReset(actorId, data.id)),
  );
}
