"use client";

import { LinkIcon } from "lucide-react";
import { ShareLink } from "@/components/share/share-link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { rotateLinkAction, setLinkEnabledAction } from "@/features/accounts/actions";
import { ConfirmAction } from "@/features/accounts/components/confirm-action";
import type { DebtorLink, ParticipantView } from "@/features/accounts/queries";
import type { ParticipantIdInput } from "@/features/accounts/schemas";
import type { ActionResult } from "@/lib/action-result";

interface DebtorLinkButtonProps {
  accountId: string;
  accountName: string;
  participant: ParticipantView;
}

function describe({ isEnabled, url }: DebtorLink): string {
  if (!isEnabled) return "Está desactivado: quien lo abra no ve nada.";
  return url
    ? "Quien lo tenga ve el saldo de esta persona en esta cuenta y puede enviar depósitos, sin contraseña."
    : "Los enlaces no están configurados en este servidor. Falta LINK_SIGNING_SECRET.";
}

/** Enlace de un deudor: compartirlo, cambiarlo por otro o desactivarlo. */
export function DebtorLinkButton({
  accountId,
  accountName,
  participant: { id, name, link },
}: DebtorLinkButtonProps): React.ReactElement {
  const target: ParticipantIdInput = { accountId, participantId: id };
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`Enlace de ${name}`}>
          <LinkIcon />
          {link.isEnabled ? "Enlace" : "Enlace desactivado"}
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-[minmax(0,1fr)]">
        <DialogHeader>
          <DialogTitle>Enlace de {name}</DialogTitle>
          <DialogDescription>{describe(link)}</DialogDescription>
        </DialogHeader>
        {link.url ? <ShareLink url={link.url} label="Enlace del deudor" title={`${accountName} en Abona`} /> : null}
        {link.isEnabled ? (
          <div className="flex flex-wrap gap-2 border-t pt-4">
            {link.url ? (
              <ConfirmAction
                trigger={
                  <Button variant="ghost" size="sm">
                    Cambiar enlace
                  </Button>
                }
                title="¿Cambiar el enlace?"
                description={`El enlace actual deja de funcionar de inmediato. Tendrás que enviarle el nuevo a ${name}.`}
                actionLabel="Cambiar"
                action={(): Promise<ActionResult<void>> => rotateLinkAction(target)}
                successMessage="Enlace nuevo listo para compartir"
              />
            ) : null}
            <ConfirmAction
              trigger={
                <Button variant="ghost" size="sm">
                  Desactivar
                </Button>
              }
              title="¿Desactivar el enlace?"
              description="Deja de funcionar de inmediato. Si lo activas después, vuelve a servir el mismo enlace."
              actionLabel="Desactivar"
              action={(): Promise<ActionResult<void>> => setLinkEnabledAction({ ...target, isEnabled: false })}
              successMessage="Enlace desactivado"
            />
          </div>
        ) : (
          <ConfirmAction
            trigger={<Button>Activar enlace</Button>}
            title="¿Activar el enlace?"
            description="Vuelve a servir el mismo enlace que tenía antes. Si lo recibió alguien más, cámbialo después de activarlo."
            actionLabel="Activar"
            action={(): Promise<ActionResult<void>> => setLinkEnabledAction({ ...target, isEnabled: true })}
            successMessage="Enlace activado"
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
