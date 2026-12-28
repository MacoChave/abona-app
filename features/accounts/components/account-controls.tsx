"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  archiveAccountAction,
  deleteAccountAction,
  restoreAccountAction,
  updateAccountAction,
} from "@/features/accounts/actions";
import { ConfirmAction } from "@/features/accounts/components/confirm-action";
import { Form, FormDialog, MoneyField, TextField } from "@/features/accounts/components/form-parts";
import type { AccountDetail } from "@/features/accounts/queries";
import { updateAccountSchema, type UpdateAccountInput } from "@/features/accounts/schemas";
import type { ActionResult } from "@/lib/action-result";
import { toInputAmount } from "@/lib/money";
import { useSubmit, type Submit } from "@/lib/use-submit";

/** Editar, archivar, eliminar o reactivar la cuenta. */
export function AccountControls({ account }: { account: AccountDetail }): React.ReactElement {
  const router: ReturnType<typeof useRouter> = useRouter();
  const accountId: string = account.id;

  if (account.status === "archived") {
    return (
      <ConfirmAction
        trigger={<Button variant="outline">Reactivar cuenta</Button>}
        title="¿Reactivar esta cuenta?"
        description={
          account.monthly
            ? "Los cargos mensuales siguen desde el próximo día de cobro. Los meses archivados no se cobran."
            : "Vas a poder hacer cambios otra vez."
        }
        actionLabel="Reactivar"
        action={(): Promise<ActionResult<void>> => restoreAccountAction({ accountId })}
        successMessage="Cuenta reactivada"
      />
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <FormDialog
        trigger={<Button variant="outline">Editar cuenta</Button>}
        title="Editar cuenta"
        description={
          account.monthly
            ? "Los cambios de día y monto aplican a los próximos cargos."
            : "Cambia el nombre o la descripción."
        }
      >
        {(close: () => void): React.ReactNode => <EditAccountForm account={account} onSaved={close} />}
      </FormDialog>
      {account.hasMovements ? (
        <ConfirmAction
          trigger={<Button variant="ghost">Archivar</Button>}
          title="¿Archivar esta cuenta?"
          description="Sale de tus cuentas activas y deja de generar cargos. Conserva su historial y puedes reactivarla."
          actionLabel="Archivar"
          action={(): Promise<ActionResult<void>> => archiveAccountAction({ accountId })}
          successMessage="Cuenta archivada"
        />
      ) : (
        <ConfirmAction
          trigger={<Button variant="ghost">Eliminar</Button>}
          title="¿Eliminar esta cuenta?"
          description="Todavía no tiene cargos ni depósitos. No se puede deshacer."
          actionLabel="Eliminar"
          action={(): Promise<ActionResult<void>> => deleteAccountAction({ accountId })}
          successMessage="Cuenta eliminada"
          onDone={(): void => router.replace("/acreedor/cuentas")}
        />
      )}
    </div>
  );
}

function EditAccountForm({
  account,
  onSaved,
}: {
  account: AccountDetail;
  onSaved: () => void;
}): React.ReactElement {
  const { monthly }: AccountDetail = account;
  const [name, setName]: [string, (value: string) => void] = useState<string>(account.name);
  const [description, setDescription]: [string, (value: string) => void] = useState<string>(
    account.description ?? "",
  );
  const [day, setDay]: [string, (value: string) => void] = useState<string>(
    String(monthly?.day ?? ""),
  );
  const [amount, setAmount]: [string, (value: string) => void] = useState<string>(
    toInputAmount(monthly?.amount ?? 0),
  );
  const hasAmount: boolean = monthly !== null && account.split !== "fixed";
  const { isPending, message, errors, submit }: Submit<UpdateAccountInput> = useSubmit(
    updateAccountSchema,
    updateAccountAction,
    (): void => {
      toast.success("Cambios guardados");
      onSaved();
    },
  );

  return (
    <Form
      message={message}
      isPending={isPending}
      submitLabel="Guardar cambios"
      onSubmit={(): void =>
        submit({
          accountId: account.id,
          name,
          description,
          day: monthly ? day : undefined,
          amount: hasAmount ? amount : undefined,
        })
      }
    >
      <TextField label="Nombre" value={name} error={errors.name?.[0]} onValueChange={setName} />
      <TextField
        label="Descripción (opcional)"
        value={description}
        error={errors.description?.[0]}
        onValueChange={setDescription}
      />
      {monthly ? (
        <TextField
          label="Día de cobro"
          inputMode="numeric"
          value={day}
          error={errors.day?.[0]}
          onValueChange={setDay}
        />
      ) : null}
      {hasAmount ? (
        <MoneyField
          label="Total de cada mes"
          value={amount}
          error={errors.amount?.[0]}
          onValueChange={setAmount}
        />
      ) : null}
    </Form>
  );
}
