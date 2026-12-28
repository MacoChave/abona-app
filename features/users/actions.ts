"use server";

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
  type AddedDebtor,
  type UserListItem,
} from "@/features/users/service";
import type { ActionResult } from "@/lib/action-result";
import { createAccessLink, type AccessLink } from "@/lib/auth/access-link";
import { runAction } from "@/lib/run-action";

export interface UserAccessLink extends AccessLink {
  userName: string;
  isInvitation: boolean;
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
