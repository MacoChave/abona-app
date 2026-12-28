"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { renewDebtorInvitationAction, type UserAccessLink } from "@/features/users/actions";
import { AccessLinkPanel } from "@/features/users/components/access-link-panel";
import { StatusLabel } from "@/features/users/components/status-label";
import type { DebtorListItem } from "@/features/users/service";
import type { ActionResult } from "@/lib/action-result";

export function DebtorList({ debtors }: { debtors: DebtorListItem[] }): React.ReactElement {
  const [link, setLink]: [UserAccessLink | null, (value: UserAccessLink | null) => void] =
    useState<UserAccessLink | null>(null);
  const [isPending, startTransition]: [boolean, React.TransitionStartFunction] = useTransition();

  function renew(debtor: DebtorListItem): void {
    startTransition(async (): Promise<void> => {
      const result: ActionResult<UserAccessLink> = await renewDebtorInvitationAction({
        id: debtor.id,
      });
      if (result.ok) setLink(result.data);
      else toast.error(result.message);
    });
  }

  return (
    <>
      <ul className="divide-y rounded-lg border bg-card">
        {debtors.map((debtor: DebtorListItem): React.ReactElement => (
          <li key={debtor.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{debtor.name}</p>
              <p className="truncate text-sm text-muted-foreground">@{debtor.username}</p>
              <StatusLabel status={debtor.status} className="mt-1" />
            </div>
            {debtor.canInvite ? (
              <Button
                variant="outline"
                size="sm"
                disabled={isPending}
                aria-label={`Generar otra invitación para ${debtor.name}`}
                onClick={(): void => renew(debtor)}
              >
                Otra invitación
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <Dialog
        open={link !== null}
        onOpenChange={(open: boolean): void => {
          if (!open) setLink(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Envía la invitación</DialogTitle>
            <DialogDescription>El enlace anterior dejó de funcionar.</DialogDescription>
          </DialogHeader>
          {link ? <AccessLinkPanel link={link} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
