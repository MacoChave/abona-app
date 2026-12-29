import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Sin conexión", robots: { index: false } };

// Next.js necesita aquí el valor literal.
// eslint-disable-next-line @typescript-eslint/typedef
export const dynamic = "force-static" as const;

/**
 * El service worker la muestra en lugar de la página pedida y conserva su dirección. Funciona sin
 * JavaScript, porque sin conexión no se descarga.
 */
export default function OfflinePage(): React.ReactElement {
  return (
    <AuthShell
      title="No tienes conexión"
      description="Abona necesita internet para mostrar tus saldos y recibir depósitos. Revisa tu conexión y vuelve a intentarlo."
    >
      <Button asChild className="h-11">
        {/* Dirección vacía: recarga la página que la persona quería abrir. */}
        <a href="">Reintentar</a>
      </Button>
    </AuthShell>
  );
}
