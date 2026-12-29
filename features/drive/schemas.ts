import { z } from "zod";
import { accountIdSchema } from "@/features/accounts/schemas";

export const emptySchema = z.object({});

const FOLDER_ID = /^[\w-]{10,200}$/;

/** Id de un enlace como drive.google.com/drive/folders/ID o drive.google.com/open?id=ID. */
export function folderIdOf(link: string): string | null {
  const url = URL.parse(link.trim());
  if (url?.protocol !== "https:" || url.hostname !== "drive.google.com") return null;
  const id = /\/folders\/([^/]+)/.exec(url.pathname)?.[1] ?? url.searchParams.get("id") ?? "";
  return FOLDER_ID.test(id) ? id : null;
}

/** El enlace se convierte en el id de la carpeta. */
export const linkFolderSchema = accountIdSchema.extend({
  link: z.string().transform((value, context): string => {
    const folderId = folderIdOf(value);
    if (folderId) return folderId;
    context.addIssue({
      code: "custom",
      message: "Pega el enlace de una carpeta, por ejemplo https://drive.google.com/drive/folders/…",
    });
    return z.NEVER;
  }),
});
export type LinkFolderInput = z.input<typeof linkFolderSchema>;
export type LinkFolderData = z.output<typeof linkFolderSchema>;

export const confirmFolderSchema = accountIdSchema.extend({
  folderId: z.string().regex(FOLDER_ID, "Autoriza la carpeta"),
});
export type ConfirmFolderInput = z.input<typeof confirmFolderSchema>;
