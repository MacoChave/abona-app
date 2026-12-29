import { z } from "zod";
import {
  ACCOUNT_STATUSES,
  FREQUENCIES,
  FULL_PERCENT,
  MAX_INSTALLMENTS,
  MAX_PARTICIPANTS,
} from "@/features/accounts/constants";
import { sum } from "@/features/accounts/rules";
import { userIdSchema } from "@/features/users/schemas";
import { isIsoDate } from "@/lib/dates";
import { formatPercent, MAX_CENTS, parseHundredths } from "@/lib/money";

/** Texto del formulario a centavos enteros. */
export const moneySchema = z.string().transform((value, context): number => {
  const cents = parseHundredths(value);
  if (cents === null) {
    context.addIssue({ code: "custom", message: "Escribe un monto, por ejemplo 1250.50" });
    return z.NEVER;
  }
  if (cents < 1 || cents > MAX_CENTS) {
    context.addIssue({ code: "custom", message: "Usa un monto entre 0.01 y 9,999,999.99" });
    return z.NEVER;
  }
  return cents;
});

/** Texto del formulario a puntos base. */
const percentSchema = z.string().transform((value, context): number => {
  const basisPoints = parseHundredths(value);
  if (basisPoints === null || basisPoints < 1 || basisPoints > FULL_PERCENT) {
    context.addIssue({ code: "custom", message: "Usa un porcentaje entre 0.01 y 100" });
    return z.NEVER;
  }
  return basisPoints;
});

const requiredDateSchema = z.string().refine(isIsoDate, "Elige una fecha");
const optionalDateSchema = z
  .string()
  .refine((value) => value === "" || isIsoDate(value), "Elige una fecha válida")
  .transform((value) => value || undefined)
  .optional();
const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Elige un mes");
const daySchema = z.coerce
  .number("Escribe un día del 1 al 31")
  .int("Escribe un día del 1 al 31")
  .min(1, "Escribe un día del 1 al 31")
  .max(31, "Escribe un día del 1 al 31");

const accountNameSchema = z
  .string()
  .trim()
  .min(2, "Escribe un nombre")
  .max(80, "Usa 80 caracteres como máximo");
const descriptionSchema = z
  .string()
  .trim()
  .max(300, "Usa 300 caracteres como máximo")
  .transform((value) => value || undefined)
  .optional();
const conceptSchema = z
  .string()
  .trim()
  .min(2, "Escribe el concepto")
  .max(80, "Usa 80 caracteres como máximo");

function hasUniqueUsers(participants: readonly { userId: string }[]): boolean {
  return new Set(participants.map(({ userId }) => userId)).size === participants.length;
}

/** Límites de toda lista de deudores. */
function debtorList<Item extends z.ZodType<{ userId: string }>>(item: Item): z.ZodArray<Item> {
  return z
    .array(item)
    .min(1, "Elige al menos un deudor")
    .max(MAX_PARTICIPANTS, `Elige ${MAX_PARTICIPANTS} deudores como máximo`)
    .refine(hasUniqueUsers, "Hay un deudor repetido");
}

/** El acreedor también paga una parte. */
const includesCreditorSchema = z.boolean().default(false);

/** Quiénes pagan un gasto y cómo se divide. */
export const sharingSchema = z.discriminatedUnion("split", [
  z.object({
    split: z.literal("equal"),
    includesCreditor: includesCreditorSchema,
    participants: debtorList(z.object({ userId: userIdSchema })),
  }),
  z.object({
    split: z.literal("fixed"),
    participants: debtorList(z.object({ userId: userIdSchema, share: moneySchema })).refine(
      (list) => sum(list.map(({ share }) => share)) <= MAX_CENTS,
      "La suma pasa de 9,999,999.99",
    ),
  }),
  z
    .object({
      split: z.literal("percent"),
      includesCreditor: includesCreditorSchema,
      participants: debtorList(z.object({ userId: userIdSchema, share: percentSchema })),
    })
    .superRefine(({ includesCreditor, participants }, context) => {
      const total = sum(participants.map(({ share }) => share));
      if (includesCreditor ? total < FULL_PERCENT : total === FULL_PERCENT) return;
      context.addIssue({
        code: "custom",
        path: ["participants"],
        message: includesCreditor
          ? `Los porcentajes suman ${formatPercent(total)}. Deja menos de 100% para que quede tu parte`
          : `Los porcentajes suman ${formatPercent(total)} y deben sumar 100%`,
      });
    }),
]);
export type SharingInput = z.input<typeof sharingSchema>;
export type SharingData = z.output<typeof sharingSchema>;

const billingSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("once"), dueDate: optionalDateSchema }),
  z.object({ type: z.literal("monthly"), day: daySchema, firstPeriod: periodSchema }),
]);

const planShape = {
  installments: z.coerce
    .number("Escribe cuántas cuotas")
    .int("Usa un número entero de cuotas")
    .min(1, "Usa al menos 1 cuota")
    .max(MAX_INSTALLMENTS, `Usa ${MAX_INSTALLMENTS} cuotas como máximo`),
  frequency: z.enum(FREQUENCIES, "Elige la frecuencia"),
  firstDueDate: requiredDateSchema,
};

const loanSchema = z
  .object({
    userId: userIdSchema,
    principal: moneySchema,
    disbursedAt: requiredDateSchema,
    ...planShape,
  })
  .refine((loan) => loan.principal >= loan.installments, {
    message: "Son demasiadas cuotas para ese monto",
    path: ["installments"],
  })
  .refine((loan) => loan.firstDueDate >= loan.disbursedAt, {
    message: "Debe ser igual o posterior a la entrega",
    path: ["firstDueDate"],
  });
export type LoanInput = z.input<typeof loanSchema>;
export type LoanData = z.output<typeof loanSchema>;

const createExpenseSchema = z
  .object({
    type: z.literal("expense"),
    name: accountNameSchema,
    description: descriptionSchema,
    billing: billingSchema,
    sharing: sharingSchema,
    /** Con monto fijo no se pide: es la suma de las partes. */
    amount: moneySchema.optional(),
  })
  .refine((data) => data.sharing.split === "fixed" || data.amount !== undefined, {
    message: "Escribe el monto total",
    path: ["amount"],
  });

const createLoanSchema = z.object({
  type: z.literal("loan"),
  name: accountNameSchema,
  description: descriptionSchema,
  loans: debtorList(loanSchema),
});

export const createAccountSchema = z.discriminatedUnion("type", [
  createExpenseSchema,
  createLoanSchema,
]);
export type CreateAccountInput = z.input<typeof createAccountSchema>;
export type CreateAccountData = z.output<typeof createAccountSchema>;
export type CreateExpenseData = z.output<typeof createExpenseSchema>;
export type CreateLoanData = z.output<typeof createLoanSchema>;

export const accountIdSchema = z.object({ accountId: userIdSchema });
export type AccountIdInput = z.input<typeof accountIdSchema>;

export const updateAccountSchema = accountIdSchema.extend({
  name: accountNameSchema,
  description: descriptionSchema,
  /** Solo en gastos mensuales; `amount` se ignora con reparto fijo. */
  day: daySchema.optional(),
  amount: moneySchema.optional(),
});
export type UpdateAccountInput = z.input<typeof updateAccountSchema>;
export type UpdateAccountData = z.output<typeof updateAccountSchema>;

export const updateSharingSchema = accountIdSchema.extend({ sharing: sharingSchema });
export type UpdateSharingInput = z.input<typeof updateSharingSchema>;
export type UpdateSharingData = z.output<typeof updateSharingSchema>;

export const addLoanSchema = accountIdSchema.extend({ loan: loanSchema });
export type AddLoanInput = z.input<typeof addLoanSchema>;
export type AddLoanData = z.output<typeof addLoanSchema>;

export const participantIdSchema = accountIdSchema.extend({ participantId: userIdSchema });
export type ParticipantIdInput = z.input<typeof participantIdSchema>;

export const setLinkEnabledSchema = participantIdSchema.extend({ isEnabled: z.boolean() });
export type SetLinkEnabledInput = z.input<typeof setLinkEnabledSchema>;

export const changePlanSchema = participantIdSchema.extend(planShape);
export type ChangePlanInput = z.input<typeof changePlanSchema>;
export type ChangePlanData = z.output<typeof changePlanSchema>;

/** Un cargo se reparte desde un total o, con monto fijo, con la parte de cada deudor. */
export const createChargeSchema = z.discriminatedUnion("mode", [
  accountIdSchema.extend({
    mode: z.literal("total"),
    concept: conceptSchema,
    dueDate: optionalDateSchema,
    amount: moneySchema,
  }),
  accountIdSchema.extend({
    mode: z.literal("parts"),
    concept: conceptSchema,
    dueDate: optionalDateSchema,
    parts: z
      .array(z.object({ participantId: userIdSchema, amount: moneySchema }))
      .min(1, "Escribe el monto de al menos un deudor")
      .max(MAX_PARTICIPANTS),
  }),
]);
export type CreateChargeInput = z.input<typeof createChargeSchema>;
export type CreateChargeData = z.output<typeof createChargeSchema>;

export const voidChargeSchema = accountIdSchema.extend({ groupId: userIdSchema });
export type VoidChargeInput = z.input<typeof voidChargeSchema>;

export const listAccountsSchema = z.object({
  estado: z.enum(ACCOUNT_STATUSES).catch("active"),
  q: z.string().trim().max(100).catch(""),
  pagina: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type ListAccountsFilters = z.output<typeof listAccountsSchema>;
