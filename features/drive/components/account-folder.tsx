"use client";

import { ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { chooseFolderAction, createFolderAction, getPickerSessionAction } from "@/features/drive/actions";
import { pickFolder } from "@/features/drive/picker";
import type { DriveStatus, PickerSession } from "@/features/drive/service";
import type { ActionResult } from "@/lib/action-result";

interface AccountFolderProps {
  accountId: string;
  isEditable: boolean;
  folderUrl: string | null;
  isMissing: boolean;
  status: DriveStatus;
  hasPicker: boolean;
}

function describe({ status, folderUrl, isMissing }: AccountFolderProps): string {
  if (status === "unconfigured") {
    return "Google Drive todavía no está configurado. Por ahora los depósitos se registran sin comprobante.";
  }
  if (status === "revoked") {
    return "Google Drive se desconectó. Vuelve a conectarlo para recibir comprobantes.";
  }
  if (status === "disconnected") {
    return "Conecta tu Google Drive para que tus deudores puedan subir comprobantes.";
  }
  if (isMissing) {
    return "La carpeta ya no está en tu Google Drive. Crea otra o elige una para volver a recibir comprobantes.";
  }
  return folderUrl
    ? "Los comprobantes de esta cuenta se guardan en tu Google Drive."
    : "La carpeta se crea con el primer comprobante, o puedes crearla ahora.";
}

export function AccountFolder(props: AccountFolderProps): React.ReactElement {
  const { accountId, isEditable, folderUrl, isMissing, status, hasPicker }: AccountFolderProps = props;
  const [isPending, startTransition]: [boolean, React.TransitionStartFunction] = useTransition();
  const isConnected: boolean = status === "connected";

  function report(result: ActionResult<void>, success: string): void {
    if (result.ok) toast.success(success);
    else toast.error(result.message);
  }

  function create(): void {
    startTransition(async (): Promise<void> => {
      report(await createFolderAction({ accountId }), "Carpeta creada");
    });
  }

  function choose(): void {
    startTransition(async (): Promise<void> => {
      const session: ActionResult<PickerSession> = await getPickerSessionAction();
      if (!session.ok) {
        toast.error(session.message);
        return;
      }
      try {
        const folderId: string | null = await pickFolder(session.data);
        if (folderId) report(await chooseFolderAction({ accountId, folderId }), "Carpeta guardada");
      } catch {
        toast.error("No se pudo abrir el selector de Google. Vuelve a intentarlo.");
      }
    });
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">Carpeta de comprobantes</h2>
        <p className="text-sm text-muted-foreground">{describe(props)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {folderUrl && !isMissing ? (
          <Button asChild variant="outline">
            <a href={folderUrl} target="_blank" rel="noreferrer">
              <ExternalLinkIcon />
              Abrir en Drive
            </a>
          </Button>
        ) : null}
        {status === "disconnected" || status === "revoked" ? (
          <Button asChild variant="outline">
            <Link href="/acreedor/drive">Conectar Google Drive</Link>
          </Button>
        ) : null}
        {isConnected && isEditable && (isMissing || !folderUrl) ? (
          <Button variant="outline" disabled={isPending} onClick={create}>
            Crear carpeta
          </Button>
        ) : null}
        {isConnected && isEditable && hasPicker ? (
          <Button variant="ghost" disabled={isPending} onClick={choose}>
            Elegir otra carpeta
          </Button>
        ) : null}
      </div>
    </section>
  );
}
