"use server";

import {
  accountIdSchema,
  addLoanSchema,
  changePlanSchema,
  createAccountSchema,
  createChargeSchema,
  participantIdSchema,
  setLinkEnabledSchema,
  updateAccountSchema,
  updateSharingSchema,
  voidChargeSchema,
  type AccountIdInput,
  type AddLoanInput,
  type ChangePlanInput,
  type CreateAccountInput,
  type CreateChargeInput,
  type ParticipantIdInput,
  type SetLinkEnabledInput,
  type UpdateAccountInput,
  type UpdateSharingInput,
  type VoidChargeInput,
} from "@/features/accounts/schemas";
import {
  addLoan,
  archiveAccount,
  changePlan,
  createAccount,
  createCharge,
  deleteAccount,
  removeLoan,
  restoreAccount,
  rotateLink,
  setLinkEnabled,
  updateAccount,
  updateSharing,
  voidCharge,
} from "@/features/accounts/service";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/run-action";

export async function createAccountAction(
  input: CreateAccountInput,
): Promise<ActionResult<{ id: string }>> {
  return runAction("acreedor", createAccountSchema, input, createAccount);
}

export async function updateAccountAction(input: UpdateAccountInput): Promise<ActionResult<void>> {
  return runAction("acreedor", updateAccountSchema, input, updateAccount);
}

export async function archiveAccountAction(input: AccountIdInput): Promise<ActionResult<void>> {
  return runAction("acreedor", accountIdSchema, input, (actorId: string, data: AccountIdInput) =>
    archiveAccount(actorId, data.accountId),
  );
}

export async function restoreAccountAction(input: AccountIdInput): Promise<ActionResult<void>> {
  return runAction("acreedor", accountIdSchema, input, (actorId: string, data: AccountIdInput) =>
    restoreAccount(actorId, data.accountId),
  );
}

export async function deleteAccountAction(input: AccountIdInput): Promise<ActionResult<void>> {
  return runAction("acreedor", accountIdSchema, input, (actorId: string, data: AccountIdInput) =>
    deleteAccount(actorId, data.accountId),
  );
}

export async function updateSharingAction(input: UpdateSharingInput): Promise<ActionResult<void>> {
  return runAction("acreedor", updateSharingSchema, input, updateSharing);
}

export async function createChargeAction(input: CreateChargeInput): Promise<ActionResult<void>> {
  return runAction("acreedor", createChargeSchema, input, createCharge);
}

export async function voidChargeAction(input: VoidChargeInput): Promise<ActionResult<void>> {
  return runAction("acreedor", voidChargeSchema, input, (actorId: string, data: VoidChargeInput) =>
    voidCharge(actorId, data.accountId, data.groupId),
  );
}

export async function addLoanAction(input: AddLoanInput): Promise<ActionResult<void>> {
  return runAction("acreedor", addLoanSchema, input, addLoan);
}

export async function changePlanAction(input: ChangePlanInput): Promise<ActionResult<void>> {
  return runAction("acreedor", changePlanSchema, input, changePlan);
}

export async function removeLoanAction(input: ParticipantIdInput): Promise<ActionResult<void>> {
  return runAction("acreedor", participantIdSchema, input, (actorId: string, data: ParticipantIdInput) =>
    removeLoan(actorId, data.accountId, data.participantId),
  );
}

export async function rotateLinkAction(input: ParticipantIdInput): Promise<ActionResult<void>> {
  return runAction("acreedor", participantIdSchema, input, rotateLink);
}

export async function setLinkEnabledAction(input: SetLinkEnabledInput): Promise<ActionResult<void>> {
  return runAction("acreedor", setLinkEnabledSchema, input, setLinkEnabled);
}
