import "server-only";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import type { Role } from "@/features/users/constants";
import { toFieldErrors, type ActionResult } from "@/lib/action-result";
import { getUserWithRole, type CurrentUser } from "@/lib/auth/session";
import { DomainError } from "@/lib/domain-error";

/** Aplica a toda Server Action: rol requerido, validación con Zod y errores previstos. */
export async function runAction<Schema extends z.ZodType, T>(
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
    if (error instanceof DomainError) {
      return {
        ok: false,
        message: error.message,
        code: error.code,
        fieldErrors: error.field ? { [error.field]: [error.message] } : undefined,
      };
    }
    console.error("Falló una acción", error);
    return { ok: false, message: "No se pudo guardar. Vuelve a intentarlo." };
  }
}
