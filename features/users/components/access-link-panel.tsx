"use client";

import { CopyIcon, Share2Icon } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { UserAccessLink } from "@/features/users/actions";
import { formatDateTime } from "@/lib/format";

/** Contenido de diálogo. El enlace se ve una sola vez: en la base solo queda su hash. */
export function AccessLinkPanel({ link }: { link: UserAccessLink }): React.ReactElement {
  const inputRef: React.RefObject<HTMLInputElement | null> = useRef<HTMLInputElement>(null);

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(link.url);
      toast.success("Enlace copiado");
    } catch {
      inputRef.current?.select();
      toast.error("No se pudo copiar. El enlace quedó seleccionado.");
    }
  }

  async function handleShare(): Promise<void> {
    if (!navigator.share) {
      await handleCopy();
      return;
    }
    try {
      await navigator.share({ title: "Tu acceso a Abona", url: link.url });
    } catch (error: unknown) {
      if (!(error instanceof DOMException && error.name === "AbortError")) await handleCopy();
    }
  }

  return (
    <div className="space-y-5">
      <DialogHeader>
        <DialogTitle>
          {link.isInvitation ? "Envía la invitación" : "Envía el enlace de acceso"}
        </DialogTitle>
        <DialogDescription>
          Comparte este enlace solo con {link.userName}. Sirve una vez y no se vuelve a mostrar.
          Vence: {formatDateTime(new Date(link.expiresAt))}
        </DialogDescription>
      </DialogHeader>
      <Input
        ref={inputRef}
        readOnly
        value={link.url}
        aria-label="Enlace de acceso"
        onFocus={(event: React.FocusEvent<HTMLInputElement>): void => event.target.select()}
      />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={handleCopy}>
          <CopyIcon />
          Copiar
        </Button>
        <Button onClick={handleShare}>
          <Share2Icon />
          Compartir
        </Button>
      </div>
    </div>
  );
}
