"use client";

import Link from "next/link";
import { useState } from "react";
import type { z } from "zod";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { createDebtorAction, type AddedDebtorResult } from "@/features/users/actions";
import { AccessLinkPanel } from "@/features/users/components/access-link-panel";
import { UserForm, type UserFormValues } from "@/features/users/components/user-form";
import { createDebtorSchema, type CreateDebtorData } from "@/features/users/schemas";
import { toFieldErrors, type ActionResult, type FieldErrors } from "@/lib/action-result";

function validate(values: UserFormValues): FieldErrors | null {
  const parsed: z.ZodSafeParseResult<CreateDebtorData> = createDebtorSchema.safeParse(values);
  return parsed.success ? null : toFieldErrors(parsed.error);
}

export function CreateDebtorPanel(): React.ReactElement {
  const [added, setAdded]: [AddedDebtorResult | null, (value: AddedDebtorResult | null) => void] =
    useState<AddedDebtorResult | null>(null);

  if (added) {
    return (
      <>
        <PageHeader
          title="Deudor agregado"
          description={
            added.link
              ? "Falta que la persona active su acceso."
              : `${added.userName} ya tiene usuario y puede entrar como siempre. Quedó en tu lista.`
          }
        />
        {added.link ? <AccessLinkPanel link={added.link} /> : null}
        <div className="flex flex-wrap gap-2 border-t pt-6">
          <Button asChild variant="outline">
            <Link href="/acreedor/deudores">Ver deudores</Link>
          </Button>
          <Button variant="ghost" onClick={(): void => setAdded(null)}>
            Agregar otro
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Agregar deudor"
        description="Al guardar obtienes un enlace para que la persona cree su contraseña."
      />
      <UserForm<AddedDebtorResult>
        hasRoles={false}
        submitLabel="Agregar deudor"
        validate={validate}
        confirmation={{ code: "USERNAME_EXISTS", actionLabel: "Agregar al usuario existente" }}
        save={(
          { name, username, email, phone }: UserFormValues,
          linkExisting: boolean,
        ): Promise<ActionResult<AddedDebtorResult>> =>
          createDebtorAction({ name, username, email, phone, linkExisting })
        }
        onSaved={setAdded}
      />
    </>
  );
}
