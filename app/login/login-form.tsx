"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { GoogleButton } from "@/components/auth/google-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signInSchema, type SignInInput } from "@/features/users/schemas";
import { toFieldErrors, type FieldErrors } from "@/lib/action-result";
import { authClient } from "@/lib/auth/client";
import { getAuthErrorMessage } from "@/lib/auth/errors";
import type { z } from "zod";

interface LoginFormProps {
  isGoogleEnabled: boolean;
  initialError: string | null;
}

export function LoginForm({ isGoogleEnabled, initialError }: LoginFormProps): React.ReactElement {
  const router: ReturnType<typeof useRouter> = useRouter();
  const [message, setMessage]: [string | null, (value: string | null) => void] = useState<
    string | null
  >(initialError);
  const [fieldErrors, setFieldErrors]: [FieldErrors, (value: FieldErrors) => void] =
    useState<FieldErrors>({});
  const [isPending, setIsPending]: [boolean, (value: boolean) => void] = useState<boolean>(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const formData: FormData = new FormData(event.currentTarget);
    const parsed: z.ZodSafeParseResult<SignInInput> = signInSchema.safeParse(
      Object.fromEntries(formData),
    );
    setMessage(null);
    setFieldErrors(parsed.success ? {} : toFieldErrors(parsed.error));
    if (!parsed.success) return;

    setIsPending(true);
    const { error }: { error: { code?: string; status: number } | null } =
      await authClient.signIn.email(parsed.data);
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
        <FieldGroup>
          <Field data-invalid={Boolean(fieldErrors.email)}>
            <FieldLabel htmlFor="email">Correo</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              className="h-11"
              aria-invalid={Boolean(fieldErrors.email)}
            />
            <FieldError>{fieldErrors.email?.[0]}</FieldError>
          </Field>
          <Field data-invalid={Boolean(fieldErrors.password)}>
            <FieldLabel htmlFor="password">Contraseña</FieldLabel>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              className="h-11"
              aria-invalid={Boolean(fieldErrors.password)}
            />
            <FieldError>{fieldErrors.password?.[0]}</FieldError>
          </Field>
          <Button type="submit" className="h-11" disabled={isPending}>
            {isPending ? "Entrando…" : "Iniciar sesión"}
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
