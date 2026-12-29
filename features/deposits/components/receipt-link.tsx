"use client";

import { FileTextIcon, ImageIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface ReceiptLinkProps {
  depositId: string;
  isImage: boolean;
  description: string;
}

/** La imagen se descarga hasta que alguien la abre, para no gastar datos en la lista. */
export function ReceiptLink({ depositId, isImage, description }: ReceiptLinkProps): React.ReactElement {
  const [hasFailed, setHasFailed]: [boolean, (value: boolean) => void] = useState<boolean>(false);
  const url: string = `/api/deposits/${depositId}/file`;

  if (!isImage) {
    return (
      <Button asChild variant="outline" size="sm">
        <a href={url} target="_blank" rel="noreferrer">
          <FileTextIcon />
          Ver PDF
        </a>
      </Button>
    );
  }
  return (
    <Dialog onOpenChange={(): void => setHasFailed(false)}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <ImageIcon />
          Ver comprobante
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Comprobante</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {hasFailed ? (
          <p role="alert" className="text-sm text-destructive">
            No se pudo abrir el comprobante. Puede que ya no esté en Google Drive o que la conexión haya terminado.
          </p>
        ) : (
          // Es un archivo privado con sesión: next/image lo guardaría en su caché.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt="Comprobante del depósito"
            className="w-full rounded-md border"
            onError={(): void => setHasFailed(true)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
