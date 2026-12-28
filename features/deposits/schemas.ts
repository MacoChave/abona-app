import { z } from "zod";
import { moneySchema } from "@/features/accounts/schemas";
import { DEPOSIT_METHODS, DEPOSIT_STATUSES } from "@/features/deposits/constants";
import { userIdSchema } from "@/features/users/schemas";
import { isIsoDate, toIsoDate } from "@/lib/dates";

const optionalTextSchema = z
  .string()
  .trim()
  .max(60, "Usa 60 caracteres como máximo")
  .transform((value) => value || undefined)
  .optional();

const depositFieldsSchema = z.object({
  method: z.enum(DEPOSIT_METHODS, "Elige cómo registrar el depósito"),
  amount: moneySchema,
  paidAt: z
    .string()
    .refine(isIsoDate, "Elige la fecha del depósito")
    .refine((value) => !isIsoDate(value) || value <= toIsoDate(new Date()), "La fecha no puede ser futura"),
  bank: optionalTextSchema,
  reference: optionalTextSchema,
  hasFile: z.boolean(),
});

/** Se revisa aunque otro campo tenga error, para marcar todo lo que falta de una vez. */
function always(): boolean {
  return true;
}

/** Lo que registra el acreedor. Puede ser efectivo, sin banco ni referencia. */
export const creditorDepositSchema = depositFieldsSchema.refine(
  ({ method, hasFile }) => method !== "screenshot" || hasFile,
  { path: ["file"], message: "Elige la foto, captura o PDF", when: always },
);

/** Sin comprobante no hay dónde leer el banco y la referencia. */
function hasDetail(data: { method: string; hasFile: boolean }, value: string | undefined): boolean {
  return data.method !== "manual" || data.hasFile || Boolean(value?.trim());
}

/** Lo que envía el deudor. Sin comprobante, el acreedor necesita con qué verificarlo. */
export const debtorDepositSchema = creditorDepositSchema
  .refine((data) => hasDetail(data, data.bank), {
    path: ["bank"],
    message: "Escribe el banco",
    when: always,
  })
  .refine((data) => hasDetail(data, data.reference), {
    path: ["reference"],
    message: "Escribe el número de referencia",
    when: always,
  });
export type DepositInput = z.input<typeof depositFieldsSchema>;
export type DepositData = z.output<typeof depositFieldsSchema>;

export const reasonSchema = z
  .string()
  .trim()
  .min(3, "Escribe el motivo")
  .max(200, "Usa 200 caracteres como máximo");

export const depositIdSchema = z.object({ depositId: userIdSchema });

export const reviewDepositSchema = z.discriminatedUnion("decision", [
  depositIdSchema.extend({ decision: z.literal("approve") }),
  depositIdSchema.extend({ decision: z.literal("reject"), reason: reasonSchema }),
]);
export type ReviewDepositInput = z.input<typeof reviewDepositSchema>;
export type ReviewDepositData = z.output<typeof reviewDepositSchema>;

export const voidDepositSchema = depositIdSchema.extend({ reason: reasonSchema });
export type VoidDepositInput = z.input<typeof voidDepositSchema>;
export type VoidDepositData = z.output<typeof voidDepositSchema>;

export const listDepositsSchema = z.object({
  estado: z.enum(DEPOSIT_STATUSES).catch("pending"),
  cuenta: userIdSchema.or(z.literal("")).catch(""),
  pagina: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type ListDepositsFilters = z.output<typeof listDepositsSchema>;
