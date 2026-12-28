"use client";

import { UserPlusIcon } from "lucide-react";
import { useState } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { createUserAction, type UserAccessLink } from "@/features/users/actions";
import { AccessLinkPanel } from "@/features/users/components/access-link-panel";
import { UserForm, type UserFormValues } from "@/features/users/components/user-form";
import { createUserSchema, type CreateUserData } from "@/features/users/schemas";
import { toFieldErrors, type FieldErrors } from "@/lib/action-result";

function validate(values: UserFormValues): FieldErrors | null {
  const parsed: z.ZodSafeParseResult<CreateUserData> = createUserSchema.safeParse(values);
  return parsed.success ? null : toFieldErrors(parsed.error);
}

export function InviteUserButton(): React.ReactElement {
  const [isOpen, setIsOpen]: [boolean, (value: boolean) => void] = useState<boolean>(false);
  const [link, setLink]: [UserAccessLink | null, (value: UserAccessLink | null) => void] =
    useState<UserAccessLink | null>(null);

  function handleOpenChange(open: boolean): void {
    if (open) setLink(null);
    setIsOpen(open);
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <UserPlusIcon />
          Invitar
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        {link ? (
          <AccessLinkPanel link={link} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Invitar usuario</DialogTitle>
              <DialogDescription>
                Al guardar obtienes un enlace para que la persona active su acceso.
              </DialogDescription>
            </DialogHeader>
            <UserForm<UserAccessLink>
              submitLabel="Crear invitación"
              validate={validate}
              save={createUserAction}
              onSaved={setLink}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
