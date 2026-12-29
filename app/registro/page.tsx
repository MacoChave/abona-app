import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { PublicLinks } from "@/components/layout/public-page";
import { homePathFor } from "@/lib/auth/permissions";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/session";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Crear cuenta" };

export default async function RegisterPage(): Promise<React.ReactElement> {
  const user: CurrentUser | null = await getCurrentUser();
  if (user) redirect(homePathFor(user.roles));

  return (
    <AuthShell
      title="Crea tu cuenta"
      description="Lleva tus gastos compartidos y préstamos como acreedor."
    >
      <RegisterForm />
      <p className="text-sm text-muted-foreground">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="font-medium text-primary underline underline-offset-4">
          Inicia sesión
        </Link>
      </p>
      <PublicLinks />
    </AuthShell>
  );
}
