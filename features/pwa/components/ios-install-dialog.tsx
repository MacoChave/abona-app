"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface IosInstallDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** iOS no deja instalar desde un botón: hay que hacerlo en el menú Compartir. */
export function IosInstallDialog({ open, onOpenChange }: IosInstallDialogProps): React.ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Instalar Abona</DialogTitle>
          <DialogDescription>En tu iPhone o iPad se instala desde el navegador.</DialogDescription>
        </DialogHeader>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Toca Compartir, el cuadro con una flecha hacia arriba.</li>
          <li>Elige “Agregar a inicio”.</li>
          <li>Toca “Agregar”.</li>
        </ol>
      </DialogContent>
    </Dialog>
  );
}
