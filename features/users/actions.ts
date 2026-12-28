"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import type { Role } from "@/features/users/constants";
import {
  createAccessLinkSchema,
  createDebtorSchema,
  createUserSchema,
  setUserStatusSchema,
  updateUserSchema,
  type CreateAccessLinkInput,
  type CreateDebtorData,
  type CreateDebtorInput,
  type CreateUserData,
  type CreateUserInput,
  type SetUserStatusInput,
  type UpdateUserInput,
} from "@/features/users/schemas";
import {
  addDebtor,
  createUser,
  prepareAccessReset,
  prepareDebtorInvitation,
  setUserStatus,
  updateUser,
  UserError,
  type AddedDebtor,
  type UserListItem,
} from "@/features/users/service";
import { toFieldErrors, type ActionResult, type FieldErrors } from "@/lib/action-result";
import { createAccessLink, type AccessLink } from "@/lib/auth/access-link";
import { getUserWithRole, type CurrentUser } from "@/lib/auth/session";

export interface UserAccessLink extends AccessLink {
  userName: string;
  isInvitation: boolean;
}

function fieldErrorsFor(error: UserError): FieldErrors | undefined {
  if (error.code === "EMAIL_TAKEN") return { email: [error.message] };
  if (error.code === "USERNAME_TAKEN") return { username: [error.message] };
  return undefined;
}

/** Aplica a toda acción del módulo: rol requerido, validación con Zod y errores previstos. */
async function runAction<Schema extends z.ZodType, T>(
  role: Role,
  schema: Schema,
  input: unknown,
  work: (actorId: string, data: z.output<Schema>) => Promise<T>,
): Promise<ActionResult<T>> {
  const actor: CurrentUser | null = await getUserWithRole(role);
  if (!actor) return { ok: false, message: "Tu sesión terminó o no tienes permiso." };

  const parsed: z.ZodSafeParseResult<z.output<Schema>> = schema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Revisa los campos marcados.",
      fieldErrors: toFieldErrors(parsed.error),
    };
  }

  try {
    const data: T = await work(actor.id, parsed.data);
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (error: unknown) {
    if (error instanceof UserError) {
      return {
        ok: false,
        message: error.message,
        code: error.code,
        fieldErrors: fieldErrorsFor(error),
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
  return runAction("admin", createUserSchema, input, async (actorId: string, data: CreateUserData) =>
    issueAccessLink(await createUser(actorId, data)),
  );
}

export async function updateUserAction(
  input: UpdateUserInput,
): Promise<ActionResult<UserListItem>> {
  return runAction("admin", updateUserSchema, input, updateUser);
}

export async function setUserStatusAction(
  input: SetUserStatusInput,
): Promise<ActionResult<UserListItem>> {
  return runAction("admin", setUserStatusSchema, input, (actorId: string, data: SetUserStatusInput) =>
    setUserStatus(actorId, data.id, data.enabled),
  );
}

export async function createAccessLinkAction(
  input: CreateAccessLinkInput,
): Promise<ActionResult<UserAccessLink>> {
  return runAction("admin", createAccessLinkSchema, input, async (actorId: string, data: CreateAccessLinkInput) =>
    issueAccessLink(await prepareAccessReset(actorId, data.id)),
  );
}

/** `link` es null cuando la persona ya tenía usuario. */
export interface AddedDebtorResult {
  userName: string;
  link: UserAccessLink | null;
}

export async function createDebtorAction(
  input: CreateDebtorInput,
): Promise<ActionResult<AddedDebtorResult>> {
  return runAction("acreedor", createDebtorSchema, input, async (actorId: string, data: CreateDebtorData) => {
    const { user, isNew }: AddedDebtor = await addDebtor(actorId, data);
    return { userName: user.name, link: isNew ? await issueAccessLink(user) : null };
  });
}

export async function renewDebtorInvitationAction(
  input: CreateAccessLinkInput,
): Promise<ActionResult<UserAccessLink>> {
  return runAction("acreedor", createAccessLinkSchema, input, async (actorId: string, data: CreateAccessLinkInput) =>
    issueAccessLink(await prepareDebtorInvitation(actorId, data.id)),
  );
}
