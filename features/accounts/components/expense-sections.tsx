"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createChargeAction, updateSharingAction, voidChargeAction } from "@/features/accounts/actions";
import { Balance } from "@/features/accounts/components/balance";
import { ConfirmAction } from "@/features/accounts/components/confirm-action";
import { DebtorLinkButton } from "@/features/accounts/components/debtor-link";
import { Form, FormDialog, MoneyField, TextField } from "@/features/accounts/components/form-parts";
import {
  SharingFields,
  toSharingInput,
  type DebtorChoice,
  type SharingValue,
} from "@/features/accounts/components/sharing-fields";
import { SPLIT_LABELS } from "@/features/accounts/constants";
import type { AccountDetail, ChargeGroupView, ParticipantView } from "@/features/accounts/queries";
import {
  createChargeSchema,
  updateSharingSchema,
  type CreateChargeInput,
  type UpdateSharingInput,
} from "@/features/accounts/schemas";
import type { ActionResult } from "@/lib/action-result";
import { formatDate } from "@/lib/dates";
import { formatMoney, formatPercent, toInputAmount } from "@/lib/money";
import { useSubmit, type Submit } from "@/lib/use-submit";
import { cn } from "@/lib/utils";

interface ExpenseSectionsProps {
  account: AccountDetail;
  /** Los que ya están, en orden de alta, y después el resto de deudores del acreedor. */
  debtors: DebtorChoice[];
}

function activeOf(account: AccountDetail): ParticipantView[] {
  return account.participants.filter(({ isActive }: ParticipantView): boolean => isActive);
}

function describeShare({ split }: AccountDetail, { share, isActive }: ParticipantView): string {
  if (!isActive) return "Ya no participa";
  if (share === null) return "Parte igual";
  return split === "percent" ? formatPercent(share) : `${formatMoney(share)} por cargo`;
}

export function ExpenseSections({ account, debtors }: ExpenseSectionsProps): React.ReactElement {
  const isEditable: boolean = account.status === "active";
  return (
    <>
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Deudores</h2>
            {account.split ? (
              <p className="text-sm text-muted-foreground">{SPLIT_LABELS[account.split]}
                {account.includesCreditor ? ", y tú pagas una parte" : null}
              </p>
            ) : null}
          </div>
          {isEditable ? (
            <FormDialog
              trigger={<Button variant="outline">Editar reparto</Button>}
              title="Deudores y reparto"
              description="Solo cambia los próximos cargos. Los que ya existen quedan igual."
            >
              {(close: () => void): React.ReactNode => (
                <SharingForm account={account} debtors={debtors} onSaved={close} />
              )}
            </FormDialog>
          ) : null}
        </div>
        <ul className="divide-y rounded-lg border bg-card">
          {account.participants.map((participant: ParticipantView): React.ReactElement => (
            <li key={participant.id} className="flex items-center gap-4 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{participant.name}</p>
                <p className="mb-2 text-sm text-muted-foreground">{describeShare(account, participant)}</p>
                <DebtorLinkButton accountId={account.id} accountName={account.name} participant={participant} />
              </div>
              <Balance balance={participant.balance} overdue={participant.overdue} />
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Cargos</h2>
          {isEditable ? (
            <FormDialog
              trigger={<Button>Agregar cargo</Button>}
              title="Agregar cargo"
              description={
                account.split === "fixed"
                  ? "Escribe cuánto le toca a cada deudor. Deja vacío a quien no pague."
                  : "El total se divide con el reparto actual de la cuenta."
              }
            >
              {(close: () => void): React.ReactNode => <ChargeForm account={account} onSaved={close} />}
            </FormDialog>
          ) : null}
        </div>
        {account.chargeGroups.length > 0 ? (
          <ul className="divide-y rounded-lg border bg-card">
            {account.chargeGroups.map((group: ChargeGroupView): React.ReactElement => (
              <ChargeRow key={group.id} group={group} accountId={account.id} isEditable={isEditable} />
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">
            Todavía no hay cargos.
          </p>
        )}
      </section>
    </>
  );
}

interface ChargeRowProps {
  group: ChargeGroupView;
  accountId: string;
  isEditable: boolean;
}

function ChargeRow({ group, accountId, isEditable }: ChargeRowProps): React.ReactElement {
  const dueText: string = group.dueDate ? `Vence el ${formatDate(group.dueDate)}` : "Sin fecha límite";
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-4 rounded-lg px-4 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{group.concept}</p>
            <p className="text-sm text-muted-foreground">{group.voided ? "Anulado" : dueText}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className={cn("font-medium tabular-nums", group.voided && "text-muted-foreground line-through")}>
              {formatMoney(group.total)}
            </p>
            <p className="text-sm text-primary">
              <span className="group-open:hidden">Ver partes</span>
              <span className="hidden group-open:inline">Ocultar</span>
            </p>
          </div>
        </summary>
        <div className="space-y-3 px-4 pb-4">
          <ul className="space-y-1 text-sm">
            {group.parts.map(({ id, name, amount }: ChargeGroupView["parts"][number]): React.ReactElement => (
              <li key={id} className="flex justify-between gap-4">
                <span className="truncate">{name}</span>
                <span className="tabular-nums">{formatMoney(amount)}</span>
              </li>
            ))}
            {group.creditorAmount > 0 ? (
              <li className="flex justify-between gap-4 text-muted-foreground">
                <span>Tu parte, no se cobra</span>
                <span className="tabular-nums">{formatMoney(group.creditorAmount)}</span>
              </li>
            ) : null}
          </ul>
          {isEditable && !group.voided ? (
            <ConfirmAction
              trigger={
                <Button variant="outline" size="sm">
                  Anular cargo
                </Button>
              }
              title={`¿Anular "${group.concept}"?`}
              description="Se quita del saldo de todos sus deudores y queda en el historial como anulado. No se puede deshacer."
              actionLabel="Anular cargo"
              action={(): Promise<ActionResult<void>> => voidChargeAction({ accountId, groupId: group.id })}
              successMessage="Cargo anulado"
            />
          ) : null}
        </div>
      </details>
    </li>
  );
}

function SharingForm({
  account,
  debtors,
  onSaved,
}: ExpenseSectionsProps & { onSaved: () => void }): React.ReactElement {
  const active: ParticipantView[] = activeOf(account);
  const [value, setValue]: [SharingValue, (value: SharingValue) => void] = useState<SharingValue>({
    split: account.split ?? "equal",
    includesCreditor: account.includesCreditor,
    selected: active.flatMap(({ userId }: ParticipantView): string[] => (userId ? [userId] : [])),
    shares: Object.fromEntries(
      active.map(({ userId, share }: ParticipantView): [string, string] => [
        userId ?? "",
        share === null ? "" : toInputAmount(share),
      ]),
    ),
  });
  const { isPending, message, errors, submit }: Submit<UpdateSharingInput> = useSubmit(
    updateSharingSchema,
    updateSharingAction,
    (): void => {
      toast.success("Reparto guardado");
      onSaved();
    },
  );
  return (
    <Form
      message={message}
      isPending={isPending}
      submitLabel="Guardar reparto"
      onSubmit={(): void =>
        submit({ accountId: account.id, sharing: toSharingInput(debtors, value) })
      }
    >
      <SharingFields
        debtors={debtors}
        value={value}
        onChange={setValue}
        total={account.monthly?.amount ?? null}
        errors={errors}
      />
    </Form>
  );
}

function ChargeForm({
  account,
  onSaved,
}: {
  account: AccountDetail;
  onSaved: () => void;
}): React.ReactElement {
  const isFixed: boolean = account.split === "fixed";
  const active: ParticipantView[] = activeOf(account);
  const [concept, setConcept]: [string, (value: string) => void] = useState<string>("");
  const [dueDate, setDueDate]: [string, (value: string) => void] = useState<string>("");
  const [amount, setAmount]: [string, (value: string) => void] = useState<string>("");
  const [parts, setParts]: [Record<string, string>, (value: Record<string, string>) => void] =
    useState<Record<string, string>>(
      Object.fromEntries(
        active.map(({ id, share }: ParticipantView): [string, string] => [id, toInputAmount(share ?? 0)]),
      ),
    );
  // Solo se envían los que tienen monto: los errores vienen con ese orden.
  const filled: ParticipantView[] = active.filter(
    ({ id }: ParticipantView): boolean => (parts[id] ?? "").trim() !== "",
  );
  const { isPending, message, errors, submit }: Submit<CreateChargeInput> = useSubmit(
    createChargeSchema,
    createChargeAction,
    (): void => {
      toast.success("Cargo agregado");
      onSaved();
    },
  );

  function handleSubmit(): void {
    const common: { accountId: string; concept: string; dueDate: string } = {
      accountId: account.id,
      concept,
      dueDate,
    };
    submit(
      isFixed
        ? {
            ...common,
            mode: "parts",
            parts: filled.map(({ id }: ParticipantView): { participantId: string; amount: string } => ({
              participantId: id,
              amount: parts[id] ?? "",
            })),
          }
        : { ...common, mode: "total", amount },
    );
  }

  return (
    <Form message={message} isPending={isPending} submitLabel="Agregar cargo" onSubmit={handleSubmit}>
      <TextField label="Concepto" value={concept} error={errors.concept?.[0]} onValueChange={setConcept} />
      {isFixed ? (
        active.map((participant: ParticipantView): React.ReactElement => (
          <MoneyField
            key={participant.id}
            label={participant.name}
            value={parts[participant.id] ?? ""}
            error={errors[`parts.${filled.indexOf(participant)}.amount`]?.[0]}
            onValueChange={(text: string): void => setParts({ ...parts, [participant.id]: text })}
          />
        ))
      ) : (
        <MoneyField label="Total" value={amount} error={errors.amount?.[0]} onValueChange={setAmount} />
      )}
      <TextField
        label="Fecha límite de pago (opcional)"
        type="date"
        value={dueDate}
        error={errors.dueDate?.[0]}
        onValueChange={setDueDate}
      />
    </Form>
  );
}
