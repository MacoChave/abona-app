import { z } from "zod";
import { isPlaceholderEmail } from "@/features/users/contact-email";
import { ROLES, USER_STATUSES } from "@/features/users/constants";

export const PASSWORD_MIN_LENGTH: number = 10;
export const PASSWORD_MAX_LENGTH: number = 128;

export const nameSchema = z
  .string()
  .trim()
  .min(2, "Escribe el nombre")
  .max(80, "Usa 80 caracteres como máximo");

export const USERNAME_MIN_LENGTH: number = 3;
export const USERNAME_MAX_LENGTH: number = 30;

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(USERNAME_MIN_LENGTH, `Usa al menos ${USERNAME_MIN_LENGTH} caracteres`)
  .max(USERNAME_MAX_LENGTH, `Usa ${USERNAME_MAX_LENGTH} caracteres como máximo`)
  .regex(/^[a-z0-9_.]+$/, "Usa solo letras sin tilde, números, punto o guion bajo");

const phoneField = z
  .string()
  .trim()
  .refine((value: string): boolean => value === "" || /^\+?\d[\d\s-]{6,18}\d$/.test(value), {
    message: "Escribe un teléfono válido, por ejemplo 5555 1234",
  });

/** Teléfono opcional: vacío equivale a no darlo. */
export const phoneSchema = phoneField
  .transform((value: string): string | undefined => value || undefined)
  .optional();

const rolesSchema = z
  .array(z.enum(ROLES))
  .min(1, "Elige al menos un rol")
  .transform((roles) => ROLES.filter((role) => roles.includes(role)));

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .refine(
    (value: string): boolean =>
      value === "" || (z.email().safeParse(value).success && !isPlaceholderEmail(value)),
    { message: "Escribe un correo válido" },
  );

/** Correo opcional: vacío equivale a no darlo. */
const emailSchema = emailField
  .transform((value: string): string | undefined => value || undefined)
  .optional();

export const userIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Identificador no válido");

export const createUserSchema = z.object({
  name: nameSchema,
  username: usernameSchema,
  email: emailSchema,
  phone: phoneSchema,
  roles: rolesSchema,
});
export type CreateUserInput = z.input<typeof createUserSchema>;
export type CreateUserData = z.output<typeof createUserSchema>;

/** Lo que un acreedor puede definir: el rol lo fija el servidor. */
export const createDebtorSchema = createUserSchema.omit({ roles: true }).extend({
  /** El acreedor confirma que quiere agregar a un usuario que ya existe. */
  linkExisting: z.boolean().optional(),
});
export type CreateDebtorInput = z.input<typeof createDebtorSchema>;
export type CreateDebtorData = z.output<typeof createDebtorSchema>;

/**
 * Al editar, `email` y `phone` son obligatorios en la entrada: omitirlos es error,
 * no "quitar el dato". Para quitarlo se envía cadena vacía.
 */
export const updateUserSchema = z.object({
  id: userIdSchema,
  name: nameSchema,
  email: emailField.transform((value: string): string | undefined => value || undefined),
  phone: phoneField.transform((value: string): string | undefined => value || undefined),
  roles: rolesSchema,
});
export type UpdateUserInput = z.input<typeof updateUserSchema>;
export type UpdateUserData = z.output<typeof updateUserSchema>;

export const setUserStatusSchema = z.object({ id: userIdSchema, enabled: z.boolean() });
export type SetUserStatusInput = z.input<typeof setUserStatusSchema>;

export const createAccessLinkSchema = z.object({ id: userIdSchema });
export type CreateAccessLinkInput = z.input<typeof createAccessLinkSchema>;

/** Los filtros vienen de la URL: un valor inválido se ignora en vez de fallar. */
export const listUsersSchema = z.object({
  q: z.string().trim().max(100).catch(""),
  rol: z.enum(ROLES).optional().catch(undefined),
  estado: z.enum(USER_STATUSES).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type ListUsersFilters = z.output<typeof listUsersSchema>;

export const listDebtorsSchema = listUsersSchema.pick({ q: true, pagina: true });
export type ListDebtorsFilters = z.output<typeof listDebtorsSchema>;

export const signInSchema = z.object({
  username: z.string().trim().toLowerCase().min(1, "Escribe tu usuario"),
  password: z.string().min(1, "Escribe tu contraseña"),
});
export type SignInInput = z.input<typeof signInSchema>;

const newPasswordShape = {
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Usa al menos ${PASSWORD_MIN_LENGTH} caracteres`)
    .max(PASSWORD_MAX_LENGTH, `Usa ${PASSWORD_MAX_LENGTH} caracteres como máximo`),
  confirmation: z.string(),
};

function passwordsMatch(data: { password: string; confirmation: string }): boolean {
  return data.password === data.confirmation;
}

const mismatch = { message: "Las contraseñas no coinciden", path: ["confirmation"] };

export const registerSchema = z
  .object({
    name: nameSchema,
    username: usernameSchema,
    email: emailSchema,
    phone: phoneSchema,
    ...newPasswordShape,
  })
  .refine(passwordsMatch, mismatch);
export type RegisterInput = z.input<typeof registerSchema>;
export type RegisterData = z.output<typeof registerSchema>;

export const setPasswordSchema = z.object(newPasswordShape).refine(passwordsMatch, mismatch);
export type SetPasswordInput = z.input<typeof setPasswordSchema>;
