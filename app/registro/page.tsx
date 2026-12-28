import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { getAuthErrorMessage } from "@/lib/auth/errors";
import { homePathFor } from "@/lib/auth/permissions";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/session";
import { isGoogleEnabled } from "@/lib/env";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Crear cuenta" };

export default async function RegisterPage({
  searchParams,
}: PageProps<"/registro">): Promise<React.ReactElement> {
  const user: CurrentUser | null = await getCurrentUser();
  if (user) redirect(homePathFor(user.roles));

  const { error }: { error?: string | string[] } = await searchParams;
  return (
    <AuthShell
      title="Crea tu cuenta"
      description="Lleva tus gastos compartidos y préstamos como acreedor."
    >
      <RegisterForm
        isGoogleEnabled={isGoogleEnabled()}
        initialError={typeof error === "string" ? getAuthErrorMessage({ code: error }) : null}
      />
      <p className="text-sm text-muted-foreground">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="font-medium text-primary underline underline-offset-4">
          Inicia sesión
        </Link>
      </p>
    </AuthShell>
  );
}
