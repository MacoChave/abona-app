"use client";

import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/features/accounts/components/confirm-action";
import { disconnectDriveAction } from "@/features/drive/actions";

export function DisconnectButton(): React.ReactElement {
  return (
    <ConfirmAction
      trigger={<Button variant="outline">Desconectar</Button>}
      title="¿Desconectar Google Drive?"
      description="Tus carpetas y archivos se quedan en tu Drive. Mientras esté desconectado, nadie puede subir ni ver comprobantes desde Abona."
      actionLabel="Desconectar"
      action={disconnectDriveAction}
      successMessage="Google Drive desconectado"
    />
  );
}
