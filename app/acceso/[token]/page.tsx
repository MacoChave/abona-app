import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { findAccessLinkOwner, type AccessLinkOwner } from "@/lib/auth/access-link";
import { isGoogleEnabled } from "@/lib/env";
import { SetPasswordForm } from "./set-password-form";

export const metadata: Metadata = { title: "Tu acceso", robots: { index: false, follow: false } };

export default async function AccessPage({
  params,
}: PageProps<"/acceso/[token]">): Promise<React.ReactElement> {
  const { token }: { token: string } = await params;
  const owner: AccessLinkOwner | null = await findAccessLinkOwner(token);

  if (!owner) {
    return (
      <AuthShell
        title="Este enlace ya no sirve"
        description="Ya se usó, venció o se generó uno más reciente. Pide otro al administrador."
      >
        <Button asChild variant="outline" className="h-11">
          <Link href="/login">Ir a iniciar sesión</Link>
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={owner.isInvitation ? `Hola, ${owner.name}` : "Crea una contraseña nueva"}
      description={
        owner.isInvitation
          ? `Crea tu contraseña para entrar con ${owner.email}.`
          : `La usarás para entrar con ${owner.email}.`
      }
    >
      <SetPasswordForm token={token} email={owner.email} isGoogleEnabled={isGoogleEnabled()} />
    </AuthShell>
  );
}
