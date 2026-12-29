"use client";

import { CopyIcon, Share2Icon } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ShareLinkProps {
  url: string;
  /** Nombre del campo para lectores de pantalla. */
  label: string;
  /** Título que recibe la aplicación donde se comparte. */
  title: string;
}

/** Enlace para copiar o compartir con el menú del teléfono. */
export function ShareLink({ url, label, title }: ShareLinkProps): React.ReactElement {
  const inputRef: React.RefObject<HTMLInputElement | null> = useRef<HTMLInputElement>(null);

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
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
      await navigator.share({ title, url });
    } catch (error: unknown) {
      if (!(error instanceof DOMException && error.name === "AbortError")) await handleCopy();
    }
  }

  return (
    <div className="space-y-5">
      <Input
        ref={inputRef}
        readOnly
        value={url}
        aria-label={label}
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
