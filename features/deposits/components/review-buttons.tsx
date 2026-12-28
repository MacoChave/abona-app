"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/features/accounts/components/confirm-action";
import { Form, FormDialog, TextField } from "@/features/accounts/components/form-parts";
import { reviewDepositAction, voidDepositAction } from "@/features/deposits/actions";
import type { DepositStatus } from "@/features/deposits/constants";
import {
  reviewDepositSchema,
  voidDepositSchema,
  type ReviewDepositInput,
  type VoidDepositInput,
} from "@/features/deposits/schemas";
import type { ActionResult } from "@/lib/action-result";
import { useSubmit, type Submit } from "@/lib/use-submit";

interface ReviewButtonsProps {
  depositId: string;
  status: DepositStatus;
  /** "Q100.00 de Ana". */
  summary: string;
}

export function ReviewButtons({ depositId, status, summary }: ReviewButtonsProps): React.ReactElement | null {
  if (status === "approved") {
    return (
      <FormDialog
        trigger={
          <Button variant="ghost" size="sm">
            Anular
          </Button>
        }
        title={`¿Anular el depósito de ${summary}?`}
        description="El monto vuelve a su saldo pendiente. No se puede deshacer."
      >
        {(close: () => void): React.ReactNode => <VoidForm depositId={depositId} onSaved={close} />}
      </FormDialog>
    );
  }
  if (status !== "pending") return null;
  return (
    <div className="ml-auto flex gap-2">
      <FormDialog
        trigger={
          <Button variant="ghost" size="sm">
            Rechazar
          </Button>
        }
        title={`¿Rechazar el depósito de ${summary}?`}
        description="El deudor verá el motivo y podrá enviar otro."
      >
        {(close: () => void): React.ReactNode => <RejectForm depositId={depositId} onSaved={close} />}
      </FormDialog>
      <ConfirmAction
        trigger={<Button size="sm">Aprobar</Button>}
        title={`¿Aprobar ${summary}?`}
        description="Se descuenta de su saldo, empezando por lo más antiguo."
        actionLabel="Aprobar"
        action={(): Promise<ActionResult<void>> => reviewDepositAction({ depositId, decision: "approve" })}
        successMessage="Depósito aprobado"
      />
    </div>
  );
}

interface ReasonFormProps {
  depositId: string;
  onSaved: () => void;
}

function RejectForm({ depositId, onSaved }: ReasonFormProps): React.ReactElement {
  const [reason, setReason]: [string, (value: string) => void] = useState<string>("");
  const { isPending, message, errors, submit }: Submit<ReviewDepositInput> = useSubmit(
    reviewDepositSchema,
    reviewDepositAction,
    (): void => {
      toast.success("Depósito rechazado");
      onSaved();
    },
  );
  return (
    <Form
      message={message}
      isPending={isPending}
      submitLabel="Rechazar depósito"
      onSubmit={(): void => submit({ depositId, decision: "reject", reason })}
    >
      <TextField label="Motivo" value={reason} error={errors.reason?.[0]} onValueChange={setReason} />
    </Form>
  );
}

function VoidForm({ depositId, onSaved }: ReasonFormProps): React.ReactElement {
  const [reason, setReason]: [string, (value: string) => void] = useState<string>("");
  const { isPending, message, errors, submit }: Submit<VoidDepositInput> = useSubmit(
    voidDepositSchema,
    voidDepositAction,
    (): void => {
      toast.success("Depósito anulado");
      onSaved();
    },
  );
  return (
    <Form
      message={message}
      isPending={isPending}
      submitLabel="Anular depósito"
      onSubmit={(): void => submit({ depositId, reason })}
    >
      <TextField label="Motivo" value={reason} error={errors.reason?.[0]} onValueChange={setReason} />
    </Form>
  );
}
