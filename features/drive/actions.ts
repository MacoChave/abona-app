"use server";

import { accountIdSchema, type AccountIdInput } from "@/features/accounts/schemas";
import { chooseFolderSchema, emptySchema, type ChooseFolderInput } from "@/features/drive/schemas";
import {
  chooseAccountFolder,
  createAccountFolder,
  disconnectDrive,
  getPickerSession,
  type PickerSession,
} from "@/features/drive/service";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/run-action";

export async function disconnectDriveAction(): Promise<ActionResult<void>> {
  return runAction("acreedor", emptySchema, {}, (actorId: string) => disconnectDrive(actorId));
}

export async function createFolderAction(input: AccountIdInput): Promise<ActionResult<void>> {
  return runAction("acreedor", accountIdSchema, input, (actorId: string, data: AccountIdInput) =>
    createAccountFolder(actorId, data.accountId),
  );
}

export async function chooseFolderAction(input: ChooseFolderInput): Promise<ActionResult<void>> {
  return runAction("acreedor", chooseFolderSchema, input, (actorId: string, data: ChooseFolderInput) =>
    chooseAccountFolder(actorId, data.accountId, data.folderId),
  );
}

export async function getPickerSessionAction(): Promise<ActionResult<PickerSession>> {
  return runAction("acreedor", emptySchema, {}, (actorId: string) => getPickerSession(actorId));
}
