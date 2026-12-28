"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { z } from "zod";
import { GoogleButton } from "@/components/auth/google-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  PASSWORD_MIN_LENGTH,
  setPasswordSchema,
  type SetPasswordInput,
} from "@/features/users/schemas";
import { toFieldErrors, type FieldErrors } from "@/lib/action-result";
import { authClient } from "@/lib/auth/client";
import { getAuthErrorMessage } from "@/lib/auth/errors";

interface SetPasswordFormProps {
  token: string;
  email: string;
  isGoogleEnabled: boolean;
}

type AuthError = { code?: string; status: number } | null;

export function SetPasswordForm({
  token,
  email,
  isGoogleEnabled,
}: SetPasswordFormProps): React.ReactElement {
  const router: ReturnType<typeof useRouter> = useRouter();
  const [message, setMessage]: [string | null, (value: string | null) => void] = useState<
    string | null
  >(null);
  const [fieldErrors, setFieldErrors]: [FieldErrors, (value: FieldErrors) => void] =
    useState<FieldErrors>({});
  const [isPending, setIsPending]: [boolean, (value: boolean) => void] = useState<boolean>(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const parsed: z.ZodSafeParseResult<SetPasswordInput> = setPasswordSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    setMessage(null);
    setFieldErrors(parsed.success ? {} : toFieldErrors(parsed.error));
    if (!parsed.success) return;

    setIsPending(true);
    const { password }: SetPasswordInput = parsed.data;
    const reset: { error: AuthError } = await authClient.resetPassword({
      token,
      newPassword: password,
    });
    if (reset.error) {
      setMessage(getAuthErrorMessage(reset.error));
      setIsPending(false);
      return;
    }
    // La contraseña ya quedó guardada: si el acceso automático falla, puede entrar a mano.
    const signIn: { error: AuthError } = await authClient.signIn.email({ email, password });
    router.replace(signIn.error ? "/login" : "/");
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
        <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
        <FieldGroup>
          <Field data-invalid={Boolean(fieldErrors.password)}>
            <FieldLabel htmlFor="password">Contraseña</FieldLabel>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              className="h-11"
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby="password-hint"
            />
            <FieldDescription id="password-hint">
              Al menos {PASSWORD_MIN_LENGTH} caracteres.
            </FieldDescription>
            <FieldError>{fieldErrors.password?.[0]}</FieldError>
          </Field>
          <Field data-invalid={Boolean(fieldErrors.confirmation)}>
            <FieldLabel htmlFor="confirmation">Repite la contraseña</FieldLabel>
            <Input
              id="confirmation"
              name="confirmation"
              type="password"
              autoComplete="new-password"
              className="h-11"
              aria-invalid={Boolean(fieldErrors.confirmation)}
            />
            <FieldError>{fieldErrors.confirmation?.[0]}</FieldError>
          </Field>
          <Button type="submit" className="h-11" disabled={isPending}>
            {isPending ? "Guardando…" : "Guardar y entrar"}
          </Button>
          {isGoogleEnabled ? (
            <>
              <FieldSeparator>o</FieldSeparator>
              <GoogleButton onError={setMessage} />
            </>
          ) : null}
        </FieldGroup>
      </form>
    </div>
  );
}
