"use server";

import {
  confirmFolderSchema,
  emptySchema,
  linkFolderSchema,
  type ConfirmFolderInput,
  type LinkFolderData,
  type LinkFolderInput,
} from "@/features/drive/schemas";
import {
  confirmFolder,
  disconnectDrive,
  linkFolder,
  type LinkFolderResult,
} from "@/features/drive/service";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/run-action";

export async function disconnectDriveAction(): Promise<ActionResult<void>> {
  return runAction("acreedor", emptySchema, {}, (actorId: string) => disconnectDrive(actorId));
}

export async function linkFolderAction(input: LinkFolderInput): Promise<ActionResult<LinkFolderResult>> {
  return runAction("acreedor", linkFolderSchema, input, (actorId: string, data: LinkFolderData) =>
    linkFolder(actorId, data.accountId, data.link),
  );
}

export async function confirmFolderAction(input: ConfirmFolderInput): Promise<ActionResult<void>> {
  return runAction("acreedor", confirmFolderSchema, input, (actorId: string, data: ConfirmFolderInput) =>
    confirmFolder(actorId, data.accountId, data.folderId),
  );
}
