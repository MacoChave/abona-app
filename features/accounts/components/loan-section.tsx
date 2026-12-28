"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { addLoanAction, changePlanAction, removeLoanAction } from "@/features/accounts/actions";
import { Balance } from "@/features/accounts/components/balance";
import { ConfirmAction } from "@/features/accounts/components/confirm-action";
import { Form, FormDialog } from "@/features/accounts/components/form-parts";
import {
  defaultLoan,
  defaultPlan,
  LoanFields,
  PlanFields,
  withFrequency,
  type LoanValue,
  type PlanValue,
} from "@/features/accounts/components/loan-fields";
import type { DebtorChoice } from "@/features/accounts/components/sharing-fields";
import {
  FREQUENCY_LABELS,
  INSTALLMENT_STATUS_LABELS,
  type InstallmentStatus,
} from "@/features/accounts/constants";
import type { AccountDetail, InstallmentView, LoanView, ParticipantView } from "@/features/accounts/queries";
import {
  addLoanSchema,
  changePlanSchema,
  type AddLoanInput,
  type ChangePlanInput,
} from "@/features/accounts/schemas";
import type { ActionResult } from "@/lib/action-result";
import { formatDate, type IsoDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { useSubmit, type Submit } from "@/lib/use-submit";
import { cn } from "@/lib/utils";

const STATUS_CLASSES: Record<InstallmentStatus, string> = {
  paid: "text-primary",
  partial: "text-foreground",
  pending: "text-muted-foreground",
  overdue: "text-destructive",
};

interface LoanSectionProps {
  account: AccountDetail;
  /** Deudores del acreedor que todavía no están en este préstamo. */
  available: DebtorChoice[];
  today: IsoDate;
}

export function LoanSection({ account, available, today }: LoanSectionProps): React.ReactElement {
  const isEditable: boolean = account.status === "active";
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Deudores</h2>
        {isEditable && available.length > 0 ? (
          <FormDialog
            trigger={<Button>Agregar deudor</Button>}
            title="Agregar deudor"
            description="Al guardar se crean todas sus cuotas."
          >
            {(close: () => void): React.ReactNode => (
              <AddLoanForm accountId={account.id} available={available} today={today} onSaved={close} />
            )}
          </FormDialog>
        ) : null}
      </div>
      {account.participants.length > 0 ? (
        <ul className="space-y-3">
          {account.participants.map((participant: ParticipantView): React.ReactElement | null =>
            participant.loan ? (
              <LoanCard
                key={participant.id}
                accountId={account.id}
                participant={participant}
                loan={participant.loan}
                today={today}
                isEditable={isEditable && participant.isActive}
              />
            ) : null,
          )}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">
          Este préstamo no tiene deudores.
        </p>
      )}
    </section>
  );
}

interface LoanCardProps {
  accountId: string;
  participant: ParticipantView;
  loan: LoanView;
  today: IsoDate;
  isEditable: boolean;
}

function LoanCard({ accountId, participant, loan, today, isEditable }: LoanCardProps): React.ReactElement {
  const { installments }: LoanView = loan;
  const paidCount: number = installments.filter(
    ({ status }: InstallmentView): boolean => status === "paid",
  ).length;
  const next: InstallmentView | undefined = installments.find(
    ({ status }: InstallmentView): boolean => status !== "paid",
  );
  return (
    <li className="rounded-lg border bg-card">
      <div className="flex items-start gap-4 px-4 pt-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{participant.name}</p>
          <p className="text-sm text-muted-foreground">
            {formatMoney(loan.principal)} entregados el {formatDate(loan.disbursedAt)}
          </p>
        </div>
        <Balance balance={participant.balance} overdue={participant.overdue} />
      </div>
      <p className="px-4 pt-2 text-sm">
        {paidCount} de {installments.length} cuotas pagadas · {FREQUENCY_LABELS[loan.frequency]}
        {next ? (
          <span className="block text-muted-foreground">
            {next.status === "overdue" ? "Cuota atrasada" : "Próxima cuota"}: {formatMoney(next.amount - next.paid)} el{" "}
            {formatDate(next.dueDate)}
          </span>
        ) : null}
      </p>
      <details className="group">
        <summary className="mt-1 flex min-h-11 cursor-pointer list-none items-center px-4 text-sm font-medium text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">Ver cuotas</span>
          <span className="hidden group-open:inline">Ocultar cuotas</span>
        </summary>
        <ol className="divide-y border-t">
          {installments.map((item: InstallmentView): React.ReactElement => (
            <li key={item.id} className="flex items-center gap-3 px-4 py-2 text-sm">
              <span className="w-7 text-muted-foreground tabular-nums">{item.number}</span>
              <span className="flex-1">{formatDate(item.dueDate)}</span>
              <span className={cn(STATUS_CLASSES[item.status])}>
                {INSTALLMENT_STATUS_LABELS[item.status]}
              </span>
              <span className="w-24 text-right tabular-nums">{formatMoney(item.amount)}</span>
            </li>
          ))}
        </ol>
      </details>
      {isEditable ? (
        <div className="flex flex-wrap gap-2 border-t px-4 py-3">
          {participant.balance > 0 ? (
            <FormDialog
              trigger={
                <Button variant="outline" size="sm">
                  Cambiar plan
                </Button>
              }
              title={`Cambiar plan de ${participant.name}`}
              description={`Se anulan las cuotas sin pagos y se crean nuevas por ${formatMoney(participant.balance)}. Lo ya abonado se conserva.`}
            >
              {(close: () => void): React.ReactNode => (
                <ChangePlanForm
                  accountId={accountId}
                  participant={participant}
                  loan={loan}
                  today={today}
                  onSaved={close}
                />
              )}
            </FormDialog>
          ) : null}
          <ConfirmAction
            trigger={
              <Button variant="ghost" size="sm">
                Quitar
              </Button>
            }
            title={`¿Quitar a ${participant.name} de este préstamo?`}
            description={
              participant.balance > 0
                ? `Se anulan sus cuotas sin pagar y dejas de cobrarle ${formatMoney(participant.balance)}. No se puede deshacer.`
                : "Ya no aparecerá en este préstamo."
            }
            actionLabel="Quitar"
            action={(): Promise<ActionResult<void>> =>
              removeLoanAction({ accountId, participantId: participant.id })
            }
            successMessage="Deudor quitado"
          />
        </div>
      ) : null}
    </li>
  );
}

interface AddLoanFormProps {
  accountId: string;
  available: DebtorChoice[];
  today: IsoDate;
  onSaved: () => void;
}

function AddLoanForm({ accountId, available, today, onSaved }: AddLoanFormProps): React.ReactElement {
  const id: string = useId();
  const [userId, setUserId]: [string, (value: string) => void] = useState<string>(available[0]?.id ?? "");
  const [loan, setLoan]: [LoanValue, (value: LoanValue) => void] = useState<LoanValue>(defaultLoan(today));
  const { isPending, message, errors, submit }: Submit<AddLoanInput> = useSubmit(
    addLoanSchema,
    addLoanAction,
    (): void => {
      toast.success("Deudor agregado");
      onSaved();
    },
  );
  return (
    <Form
      message={message}
      isPending={isPending}
      submitLabel="Agregar deudor"
      onSubmit={(): void => submit({ accountId, loan: { userId, ...loan } })}
    >
      <Field>
        <FieldLabel htmlFor={id}>Deudor</FieldLabel>
        <div className="*:w-full">
          <NativeSelect
            id={id}
            value={userId}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>): void => setUserId(event.target.value)}
          >
            {available.map((debtor: DebtorChoice): React.ReactElement => (
              <NativeSelectOption key={debtor.id} value={debtor.id}>
                {debtor.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <FieldError>{errors["loan.userId"]?.[0]}</FieldError>
      </Field>
      <LoanFields value={loan} onChange={setLoan} errors={errors} path="loan" />
    </Form>
  );
}

interface ChangePlanFormProps {
  accountId: string;
  participant: ParticipantView;
  loan: LoanView;
  today: IsoDate;
  onSaved: () => void;
}

function ChangePlanForm({
  accountId,
  participant,
  loan,
  today,
  onSaved,
}: ChangePlanFormProps): React.ReactElement {
  const [plan, setPlan]: [PlanValue, (value: PlanValue) => void] = useState<PlanValue>(
    withFrequency(defaultPlan(today), loan.frequency),
  );
  const { isPending, message, errors, submit }: Submit<ChangePlanInput> = useSubmit(
    changePlanSchema,
    changePlanAction,
    (): void => {
      toast.success("Plan actualizado");
      onSaved();
    },
  );
  return (
    <Form
      message={message}
      isPending={isPending}
      submitLabel="Cambiar plan"
      onSubmit={(): void => submit({ accountId, participantId: participant.id, ...plan })}
    >
      <PlanFields
        value={plan}
        onChange={setPlan}
        principal={participant.balance}
        errorFor={(field: string): string | undefined => errors[field]?.[0]}
      />
    </Form>
  );
}
