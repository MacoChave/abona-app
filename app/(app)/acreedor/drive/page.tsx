import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DisconnectButton } from "@/features/drive/components/disconnect-button";
import { getDriveConnection, type DriveConnection, type DriveStatus } from "@/features/drive/service";
import { requireRole, type CurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Google Drive" };

const STATUS_TEXT: Record<DriveStatus, string> = {
  unconfigured: "Todavía no está configurado en esta aplicación. Habla con el administrador.",
  disconnected: "Sin conectar. Tus deudores solo pueden enviar depósitos sin comprobante.",
  revoked: "Google ya no nos da acceso. Vuelve a conectar para recibir y ver comprobantes.",
  connected: "Conectado. En cada cuenta, pega el enlace de su carpeta para recibir comprobantes.",
};

/** Lo que responde /api/drive/callback cuando no se pudo conectar. */
const PROBLEMS: Record<string, string> = {
  cancelado: "No se conectó porque cancelaste el permiso en Google.",
  "sin-permiso": "Google no nos dio acceso a Drive. Vuelve a conectar y marca la casilla del permiso.",
  error: "No se pudo conectar con Google. Vuelve a intentarlo.",
};

export default async function DrivePage({
  searchParams,
}: PageProps<"/acreedor/drive">): Promise<React.ReactElement> {
  const creditor: CurrentUser = await requireRole("acreedor");
  const { resultado }: { resultado?: string | string[] } = await searchParams;
  const { status, email }: DriveConnection = await getDriveConnection(creditor.id);
  const problem: string | undefined = typeof resultado === "string" ? PROBLEMS[resultado] : undefined;

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageHeader title="Google Drive" description="Aquí se guardan los comprobantes de tus cuentas." />
      {problem ? (
        <Alert variant="destructive">
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
      <div className="space-y-4 rounded-lg border bg-card px-4 py-4">
        <div>
          {email ? <p className="font-medium break-words">{email}</p> : null}
          <p className="text-sm text-muted-foreground">{STATUS_TEXT[status]}</p>
        </div>
        {status === "disconnected" || status === "revoked" ? (
          <Button asChild>
            {/* Navegación completa: la ruta responde con una redirección a Google. */}
            <a href="/api/drive/connect">Conectar Google Drive</a>
          </Button>
        ) : null}
        {status === "connected" ? <DisconnectButton /> : null}
      </div>
      {status === "unconfigured" ? null : (
        <p className="text-sm text-muted-foreground">
          Abona solo ve las carpetas que tú autorizas y los comprobantes que guarda. No ve el resto de tu Drive.
        </p>
      )}
    </div>
  );
}
