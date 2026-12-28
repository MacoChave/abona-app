"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PASSWORD_MIN_LENGTH, registerSchema, type RegisterData, type RegisterInput } from "@/features/users/schemas";
import { toFieldErrors, type FieldErrors } from "@/lib/action-result";
import { authClient } from "@/lib/auth/client";
import { getAuthErrorMessage } from "@/lib/auth/errors";

interface FieldConfig {
  name: keyof RegisterInput;
  label: string;
  type: "text" | "email" | "tel" | "password";
  autoComplete: string;
  hint?: string;
}

const FIELDS: readonly FieldConfig[] = [
  { name: "name", label: "Nombre", type: "text", autoComplete: "name" },
  {
    name: "username",
    label: "Usuario",
    type: "text",
    autoComplete: "username",
    hint: "Con él vas a entrar. Letras sin tilde, números, punto o guion bajo.",
  },
  { name: "email", label: "Correo (opcional)", type: "email", autoComplete: "email" },
  { name: "phone", label: "Teléfono (opcional)", type: "tel", autoComplete: "tel" },
  {
    name: "password",
    label: "Contraseña",
    type: "password",
    autoComplete: "new-password",
    hint: `Al menos ${PASSWORD_MIN_LENGTH} caracteres.`,
  },
  {
    name: "confirmation",
    label: "Repite la contraseña",
    type: "password",
    autoComplete: "new-password",
  },
];

export function RegisterForm(): React.ReactElement {
  const router: ReturnType<typeof useRouter> = useRouter();
  const [message, setMessage]: [string | null, (value: string | null) => void] = useState<
    string | null
  >(null);
  const [fieldErrors, setFieldErrors]: [FieldErrors, (value: FieldErrors) => void] =
    useState<FieldErrors>({});
  const [isPending, setIsPending]: [boolean, (value: boolean) => void] = useState<boolean>(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const parsed: z.ZodSafeParseResult<RegisterData> = registerSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    setMessage(null);
    setFieldErrors(parsed.success ? {} : toFieldErrors(parsed.error));
    if (!parsed.success) return;

    setIsPending(true);
    const { name, username, email, phone, password }: RegisterData = parsed.data;
    const { error }: { error: { code?: string; status: number } | null } =
      await authClient.signUp.email({
        name,
        username,
        // Vacío: el servidor guarda un marcador interno.
        email: email ?? "",
        password,
        ...(phone ? { phone } : {}),
      });
    if (error) {
      setMessage(getAuthErrorMessage(error));
      setIsPending(false);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {message ? (
        <Alert variant="destructive">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      ) : null}
      <form method="post" onSubmit={handleSubmit} noValidate>
        <FieldGroup className="gap-5">
          {FIELDS.map(({ name, label, type, autoComplete, hint }: FieldConfig): React.ReactElement => (
            <Field key={name} data-invalid={Boolean(fieldErrors[name])}>
              <FieldLabel htmlFor={name}>{label}</FieldLabel>
              <Input
                id={name}
                name={name}
                type={type}
                autoComplete={autoComplete}
                className="h-11"
                aria-invalid={Boolean(fieldErrors[name])}
                aria-describedby={hint ? `${name}-hint` : undefined}
              />
              {hint ? <FieldDescription id={`${name}-hint`}>{hint}</FieldDescription> : null}
              <FieldError>{fieldErrors[name]?.[0]}</FieldError>
            </Field>
          ))}
          <Button type="submit" className="h-11" disabled={isPending}>
            {isPending ? "Creando…" : "Crear cuenta"}
          </Button>
        </FieldGroup>
      </form>
    </div>
  );
}
