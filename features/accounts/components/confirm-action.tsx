"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { ActionResult } from "@/lib/action-result";

interface ConfirmActionProps {
  trigger: React.ReactElement;
  title: string;
  description: string;
  actionLabel: string;
  action: () => Promise<ActionResult<void>>;
  successMessage: string;
  onDone?: () => void;
}

export function ConfirmAction({
  trigger,
  title,
  description,
  actionLabel,
  action,
  successMessage,
  onDone,
}: ConfirmActionProps): React.ReactElement {
  const [open, setOpen]: [boolean, (value: boolean) => void] = useState<boolean>(false);
  const [isPending, startTransition]: [boolean, React.TransitionStartFunction] = useTransition();

  function confirm(event: React.MouseEvent): void {
    // El diálogo se cierra cuando termina la acción, no al presionar.
    event.preventDefault();
    startTransition(async (): Promise<void> => {
      const result: ActionResult<void> = await action();
      setOpen(false);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(successMessage);
      onDone?.();
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancelar</AlertDialogCancel>
          <AlertDialogAction disabled={isPending} onClick={confirm}>
            {isPending ? "Un momento…" : actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
