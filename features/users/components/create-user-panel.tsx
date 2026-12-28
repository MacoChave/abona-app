"use client";

import Link from "next/link";
import { useState } from "react";
import type { z } from "zod";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { createUserAction, type UserAccessLink } from "@/features/users/actions";
import { AccessLinkPanel } from "@/features/users/components/access-link-panel";
import { UserForm, type UserFormValues } from "@/features/users/components/user-form";
import { createUserSchema, type CreateUserData } from "@/features/users/schemas";
import { toFieldErrors, type ActionResult, type FieldErrors } from "@/lib/action-result";

function validate(values: UserFormValues): FieldErrors | null {
  const parsed: z.ZodSafeParseResult<CreateUserData> = createUserSchema.safeParse(values);
  return parsed.success ? null : toFieldErrors(parsed.error);
}

export function CreateUserPanel(): React.ReactElement {
  const [link, setLink]: [UserAccessLink | null, (value: UserAccessLink | null) => void] =
    useState<UserAccessLink | null>(null);

  if (link) {
    return (
      <>
        <PageHeader title="Usuario creado" description="Falta que la persona active su acceso." />
        <AccessLinkPanel link={link} />
        <div className="flex flex-wrap gap-2 border-t pt-6">
          <Button asChild variant="outline">
            <Link href="/admin/usuarios">Ver usuarios</Link>
          </Button>
          <Button variant="ghost" onClick={(): void => setLink(null)}>
            Crear otro
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Crear usuario"
        description="Al guardar obtienes un enlace para que la persona cree su contraseña."
      />
      <UserForm<UserAccessLink>
        submitLabel="Crear usuario"
        validate={validate}
        save={(values: UserFormValues): Promise<ActionResult<UserAccessLink>> => createUserAction(values)}
        onSaved={setLink}
      />
    </>
  );
}
