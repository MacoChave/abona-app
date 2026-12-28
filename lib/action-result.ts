import { z } from "zod";

export type FieldErrors = Partial<Record<string, string[]>>;

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; message: string; code?: string; fieldErrors?: FieldErrors };

/** Agrupa por campo. En listas también guarda la ruta completa: "loans" y "loans.0.principal". */
export function toFieldErrors(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const field: string = String(issue.path[0] ?? "form");
    const path: string = issue.path.map(String).join(".");
    (errors[field] ??= []).push(issue.message);
    if (issue.path.length > 1) (errors[path] ??= []).push(issue.message);
  }
  return errors;
}
