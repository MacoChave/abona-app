"use client";

import { EllipsisVerticalIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { z } from "zod";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  createAccessLinkAction,
  setUserStatusAction,
  updateUserAction,
  type UserAccessLink,
} from "@/features/users/actions";
import { AccessLinkPanel } from "@/features/users/components/access-link-panel";
import { UserForm, type UserFormValues } from "@/features/users/components/user-form";
import { ROLE_LABELS, STATUS_LABELS, type Role, type UserStatus } from "@/features/users/constants";
import { updateUserSchema, type UpdateUserData } from "@/features/users/schemas";
import type { UserListItem } from "@/features/users/service";
import { toFieldErrors, type ActionResult, type FieldErrors } from "@/lib/action-result";
import { cn } from "@/lib/utils";

/** Diálogo abierto. Vive en la lista porque la fila puede salir del filtro al guardar. */
type OpenDialog =
  | { type: "edit"; user: UserListItem }
  | { type: "disable"; user: UserListItem }
  | { type: "reset"; user: UserListItem }
  | { type: "link"; link: UserAccessLink };

interface UserListProps {
  users: UserListItem[];
  currentUserId: string;
}

const STATUS_DOTS: Record<UserStatus, string> = {
  invited: "bg-amber-500",
  active: "bg-primary",
  disabled: "bg-muted-foreground",
};

export function UserList({ users, currentUserId }: UserListProps): React.ReactElement {
  const [dialog, setDialog]: [OpenDialog | null, (value: OpenDialog | null) => void] =
    useState<OpenDialog | null>(null);
  const [isPending, startTransition]: [boolean, React.TransitionStartFunction] = useTransition();

  function closeDialog(): void {
    setDialog(null);
  }

  function changeStatus(user: UserListItem, enabled: boolean): void {
    startTransition(async (): Promise<void> => {
      const result: ActionResult<UserListItem> = await setUserStatusAction({ id: user.id, enabled });
      if (result.ok) toast.success(`${user.name} quedó ${enabled ? "activado" : "desactivado"}`);
      else toast.error(result.message);
      closeDialog();
    });
  }

  function generateLink(user: UserListItem): void {
    startTransition(async (): Promise<void> => {
      const result: ActionResult<UserAccessLink> = await createAccessLinkAction({ id: user.id });
      if (result.ok) {
        setDialog({ type: "link", link: result.data });
        return;
      }
      toast.error(result.message);
      closeDialog();
    });
  }

  return (
    <>
      {users.length > 0 ? (
        <ul className="divide-y rounded-lg border bg-card">
          {users.map((user: UserListItem): React.ReactElement => (
            <UserRow
              key={user.id}
              user={user}
              isCurrentUser={user.id === currentUserId}
              onSelect={setDialog}
              onEnable={(): void => changeStatus(user, true)}
            />
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">
          Ningún usuario coincide con la búsqueda.
        </p>
      )}

      <Dialog
        open={dialog?.type === "edit" || dialog?.type === "link"}
        onOpenChange={(open: boolean): void => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          {dialog?.type === "edit" ? (
            <EditUser user={dialog.user} onClose={closeDialog} />
          ) : dialog?.type === "link" ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {dialog.link.isInvitation ? "Envía la invitación" : "Envía el enlace de acceso"}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Enlace de un solo uso para {dialog.link.userName}
                </DialogDescription>
              </DialogHeader>
              <AccessLinkPanel link={dialog.link} />
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={dialog?.type === "disable" || dialog?.type === "reset"}
        onOpenChange={(open: boolean): void => {
          if (!open && !isPending) closeDialog();
        }}
      >
        <AlertDialogContent>
          {dialog?.type === "disable" ? (
            <ConfirmContent
              title={`¿Desactivar a ${dialog.user.name}?`}
              description="Sus sesiones se cierran de inmediato y no podrá entrar hasta que lo actives de nuevo."
              confirmLabel="Desactivar"
              isDestructive
              isPending={isPending}
              onConfirm={(): void => changeStatus(dialog.user, false)}
            />
          ) : dialog?.type === "reset" ? (
            <ConfirmContent
              title={
                dialog.user.status === "invited"
                  ? `¿Generar otra invitación para ${dialog.user.name}?`
                  : `¿Restablecer el acceso de ${dialog.user.name}?`
              }
              description={
                dialog.user.status === "invited"
                  ? "El enlace anterior dejará de funcionar."
                  : "Se cierran sus sesiones y obtienes un enlace para que cree otra contraseña."
              }
              confirmLabel="Generar enlace"
              isPending={isPending}
              onConfirm={(): void => generateLink(dialog.user)}
            />
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

interface UserRowProps {
  user: UserListItem;
  isCurrentUser: boolean;
  onSelect: (dialog: OpenDialog) => void;
  onEnable: () => void;
}

function UserRow({ user, isCurrentUser, onSelect, onEnable }: UserRowProps): React.ReactElement {
  const isDisabled: boolean = user.status === "disabled";

  return (
    <li className="flex items-center gap-3 py-3 pr-2 pl-4">
      <div className="grid min-w-0 flex-1 gap-2 md:grid-cols-[minmax(0,1fr)_auto_7rem] md:items-center md:gap-6">
        <div className={cn("min-w-0", isDisabled && "text-muted-foreground")}>
          <p className="truncate font-medium">
            {user.name}
            {isCurrentUser ? <span className="font-normal text-muted-foreground"> (tú)</span> : null}
          </p>
          <p className="truncate text-sm text-muted-foreground">{user.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {user.roles.map((role: Role): React.ReactElement => (
            <Badge key={role} variant="secondary">
              {ROLE_LABELS[role]}
            </Badge>
          ))}
          <StatusLabel status={user.status} className="ml-1 md:hidden" />
        </div>
        <StatusLabel status={user.status} className="hidden md:inline-flex" />
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-lg" aria-label={`Acciones para ${user.name}`}>
            <EllipsisVerticalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={(): void => onSelect({ type: "edit", user })}>
            Editar
          </DropdownMenuItem>
          {isCurrentUser ? null : isDisabled ? (
            <DropdownMenuItem onSelect={onEnable}>Activar</DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem onSelect={(): void => onSelect({ type: "reset", user })}>
                {user.status === "invited" ? "Generar otra invitación" : "Restablecer acceso"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={(): void => onSelect({ type: "disable", user })}
              >
                Desactivar
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function StatusLabel({
  status,
  className,
}: {
  status: UserStatus;
  className?: string;
}): React.ReactElement {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm", className)}>
      <span className={cn("size-2 rounded-full", STATUS_DOTS[status])} aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}

function EditUser({
  user,
  onClose,
}: {
  user: UserListItem;
  onClose: () => void;
}): React.ReactElement {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Editar usuario</DialogTitle>
        <DialogDescription>Los cambios de rol aplican de inmediato.</DialogDescription>
      </DialogHeader>
      <UserForm<UserListItem>
        user={user}
        submitLabel="Guardar cambios"
        validate={(values: UserFormValues): FieldErrors | null => {
          const parsed: z.ZodSafeParseResult<UpdateUserData> = updateUserSchema.safeParse({
            ...values,
            id: user.id,
          });
          return parsed.success ? null : toFieldErrors(parsed.error);
        }}
        save={({ name, phone, roles }: UserFormValues): Promise<ActionResult<UserListItem>> =>
          updateUserAction({ id: user.id, name, phone, roles })
        }
        onSaved={(): void => {
          toast.success("Cambios guardados");
          onClose();
        }}
      />
    </>
  );
}

interface ConfirmContentProps {
  title: string;
  description: string;
  confirmLabel: string;
  isDestructive?: boolean;
  isPending: boolean;
  onConfirm: () => void;
}

function ConfirmContent({
  title,
  description,
  confirmLabel,
  isDestructive = false,
  isPending,
  onConfirm,
}: ConfirmContentProps): React.ReactElement {
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={isPending}>Cancelar</AlertDialogCancel>
        <Button
          variant={isDestructive ? "destructive" : "default"}
          disabled={isPending}
          onClick={onConfirm}
        >
          {isPending ? "Un momento…" : confirmLabel}
        </Button>
      </AlertDialogFooter>
    </>
  );
}
