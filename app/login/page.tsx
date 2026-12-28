import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { getAuthErrorMessage } from "@/lib/auth/errors";
import { homePathFor } from "@/lib/auth/permissions";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/session";
import { isGoogleEnabled } from "@/lib/env";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default async function LoginPage({
  searchParams,
}: PageProps<"/login">): Promise<React.ReactElement> {
  const user: CurrentUser | null = await getCurrentUser();
  if (user) redirect(homePathFor(user.roles));

  const { error }: { error?: string | string[] } = await searchParams;
  return (
    <AuthShell title="Inicia sesión" description="Usa el correo con el que te invitaron.">
      <LoginForm
        isGoogleEnabled={isGoogleEnabled()}
        initialError={typeof error === "string" ? getAuthErrorMessage({ code: error }) : null}
      />
    </AuthShell>
  );
}
