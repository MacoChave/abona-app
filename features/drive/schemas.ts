import { z } from "zod";
import { accountIdSchema } from "@/features/accounts/schemas";

export const emptySchema = z.object({});

export const chooseFolderSchema = accountIdSchema.extend({
  folderId: z.string().regex(/^[\w-]{10,200}$/, "Elige una carpeta"),
});
export type ChooseFolderInput = z.input<typeof chooseFolderSchema>;
