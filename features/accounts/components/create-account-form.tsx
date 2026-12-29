"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { createAccountAction } from "@/features/accounts/actions";
import { Form, MoneyField, TextField } from "@/features/accounts/components/form-parts";
import { defaultLoan, LoanFields, type LoanValue } from "@/features/accounts/components/loan-fields";
import {
  SharingFields,
  toSharingInput,
  type DebtorChoice,
  type SharingValue,
} from "@/features/accounts/components/sharing-fields";
import {
  ACCOUNT_TYPE_LABELS,
  ACCOUNT_TYPES,
  BILLING_LABELS,
  BILLING_TYPES,
  MAX_PAST_MONTHS,
  type AccountType,
  type BillingType,
} from "@/features/accounts/constants";
import { duePeriods } from "@/features/accounts/rules";
import { createAccountSchema, type CreateAccountInput, type LoanInput } from "@/features/accounts/schemas";
import { addMonths, dateParts, formatPeriod, periodOf, type IsoDate, type Period } from "@/lib/dates";
import { parseHundredths } from "@/lib/money";
import { useSubmit, type Submit } from "@/lib/use-submit";

const TYPE_DESCRIPTIONS: Record<AccountType, string> = {
  expense: "Un total que se divide entre varias personas.",
  loan: "Cada deudor tiene su monto y sus cuotas, sin interés.",
};

interface FormValue {
  type: AccountType;
  name: string;
  description: string;
  billing: BillingType;
  amount: string;
  dueDate: string;
  day: string;
  firstPeriod: Period;
  sharing: SharingValue;
  /** Préstamos por deudor. Quitar la marca conserva lo escrito. */
  loans: Record<string, LoanValue>;
  borrowers: string[];
}

/** Desde el mes más antiguo que se acepta hasta tres meses adelante. */
function periodOptions(today: IsoDate): Period[] {
  return Array.from({ length: MAX_PAST_MONTHS + 4 }, (_: unknown, index: number): Period =>
    addMonths(periodOf(today), index - MAX_PAST_MONTHS),
  );
}

/** Avisa cuántos cargos se crean al guardar si el gasto empezó en un mes pasado. */
function describePastCharges(firstPeriod: Period, day: string, today: IsoDate): string | null {
  const dayNumber: number = Number(day);
  if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 31) return null;
  const periods: Period[] = duePeriods(firstPeriod, dayNumber, today);
  const last: Period | undefined = periods.at(-1);
  if (firstPeriod >= periodOf(today) || !last) return null;
  const range: string =
    periods.length === 1
      ? `Se creará el cargo de ${formatPeriod(last).toLowerCase()}`
      : `Se crearán ${periods.length} cargos, de ${formatPeriod(firstPeriod).toLowerCase()} a ${formatPeriod(last).toLowerCase()}`;
  return `${range}, con el total y el reparto de esta cuenta. Registra después lo que ya te pagaron.`;
}

interface CreateAccountFormProps {
  debtors: DebtorChoice[];
  /** Hoy en Guatemala, dado por el servidor. */
  today: IsoDate;
}

export function CreateAccountForm({ debtors, today }: CreateAccountFormProps): React.ReactElement {
  const id: string = useId();
  const router: ReturnType<typeof useRouter> = useRouter();
  const [value, setValue]: [FormValue, (value: FormValue) => void] = useState<FormValue>({
    type: "expense",
    name: "",
    description: "",
    billing: "once",
    amount: "",
    dueDate: "",
    day: String(dateParts(today).day),
    firstPeriod: periodOf(today),
    sharing: { split: "equal", includesCreditor: false, selected: [], shares: {} },
    loans: {},
    borrowers: [],
  });
  const { isPending, message, errors, submit }: Submit<CreateAccountInput> = useSubmit(
    createAccountSchema,
    createAccountAction,
    ({ id: accountId }: { id: string }): void => router.push(`/acreedor/cuentas/${accountId}`),
  );

  function update(changes: Partial<FormValue>): void {
    setValue({ ...value, ...changes });
  }

  const borrowers: DebtorChoice[] = debtors.filter((debtor: DebtorChoice): boolean =>
    value.borrowers.includes(debtor.id),
  );
  const loanOf: (debtorId: string) => LoanValue = (debtorId: string): LoanValue =>
    value.loans[debtorId] ?? defaultLoan(today);

  function handleSubmit(): void {
    const { name, description }: FormValue = value;
    if (value.type === "loan") {
      submit({
        type: "loan",
        name,
        description,
        loans: borrowers.map((debtor: DebtorChoice): LoanInput => ({
          userId: debtor.id,
          ...loanOf(debtor.id),
        })),
      });
      return;
    }
    submit({
      type: "expense",
      name,
      description,
      billing:
        value.billing === "once"
          ? { type: "once", dueDate: value.dueDate }
          : { type: "monthly", day: value.day, firstPeriod: value.firstPeriod },
      sharing: toSharingInput(debtors, value.sharing),
      amount: value.sharing.split === "fixed" ? undefined : value.amount,
    });
  }

  const pastCharges: string | null = describePastCharges(value.firstPeriod, value.day, today);

  return (
    <Form message={message} isPending={isPending} submitLabel="Crear cuenta" onSubmit={handleSubmit}>
      <FieldSet className="gap-0">
        <FieldLegend variant="label">Tipo de cuenta</FieldLegend>
        <RadioGroup
          value={value.type}
          onValueChange={(type: string): void => update({ type: type as AccountType })}
          className="sm:grid-cols-2"
        >
          {ACCOUNT_TYPES.map((type: AccountType): React.ReactElement => (
            <FieldLabel key={type} htmlFor={`${id}-${type}`} className="bg-card">
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldTitle>{ACCOUNT_TYPE_LABELS[type]}</FieldTitle>
                  <FieldDescription>{TYPE_DESCRIPTIONS[type]}</FieldDescription>
                </FieldContent>
                <RadioGroupItem value={type} id={`${id}-${type}`} />
              </Field>
            </FieldLabel>
          ))}
        </RadioGroup>
      </FieldSet>
      <TextField
        label="Nombre"
        value={value.name}
        error={errors.name?.[0]}
        placeholder={value.type === "expense" ? "Internet de la casa" : "Préstamo para la moto"}
        onValueChange={(name: string): void => update({ name })}
      />
      <TextField
        label="Descripción (opcional)"
        value={value.description}
        error={errors.description?.[0]}
        onValueChange={(description: string): void => update({ description })}
      />

      {value.type === "expense" ? (
        <>
          <Field>
            <FieldLabel htmlFor={`${id}-billing`}>Se cobra</FieldLabel>
            <div className="*:w-full">
              <NativeSelect
                id={`${id}-billing`}
                value={value.billing}
                onChange={(event: React.ChangeEvent<HTMLSelectElement>): void =>
                  update({ billing: event.target.value as BillingType })
                }
              >
                {BILLING_TYPES.map((type: BillingType): React.ReactElement => (
                  <NativeSelectOption key={type} value={type}>
                    {BILLING_LABELS[type]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          </Field>
          {value.billing === "monthly" ? (
            <div className="grid grid-cols-2 items-start gap-3">
              <TextField
                label="Día de cobro"
                inputMode="numeric"
                value={value.day}
                error={errors["billing.day"]?.[0]}
                hint="Si el mes es más corto, el último día."
                onValueChange={(day: string): void => update({ day })}
              />
              <Field data-invalid={Boolean(errors["billing.firstPeriod"])}>
                <FieldLabel htmlFor={`${id}-period`}>Primer mes</FieldLabel>
                <div className="*:w-full">
                  <NativeSelect
                    id={`${id}-period`}
                    value={value.firstPeriod}
                    onChange={(event: React.ChangeEvent<HTMLSelectElement>): void =>
                      update({ firstPeriod: event.target.value })
                    }
                  >
                    {periodOptions(today).map((period: Period): React.ReactElement => (
                      <NativeSelectOption key={period} value={period}>
                        {formatPeriod(period)}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <FieldError>{errors["billing.firstPeriod"]?.[0]}</FieldError>
              </Field>
              {pastCharges ? (
                <p role="status" className="col-span-2 text-sm text-muted-foreground">
                  {pastCharges}
                </p>
              ) : null}
            </div>
          ) : (
            <TextField
              label="Fecha límite de pago (opcional)"
              type="date"
              value={value.dueDate}
              error={errors["billing.dueDate"]?.[0]}
              onValueChange={(dueDate: string): void => update({ dueDate })}
            />
          )}
          {value.sharing.split === "fixed" ? null : (
            <MoneyField
              label={value.billing === "monthly" ? "Total de cada mes" : "Total"}
              value={value.amount}
              error={errors.amount?.[0]}
              onValueChange={(amount: string): void => update({ amount })}
            />
          )}
          <SharingFields
            debtors={debtors}
            value={value.sharing}
            onChange={(sharing: SharingValue): void => update({ sharing })}
            total={parseHundredths(value.amount)}
            errors={errors}
          />
        </>
      ) : (
        <FieldSet className="gap-0">
          <FieldLegend variant="label">Deudores</FieldLegend>
          <ul className="divide-y rounded-lg border bg-card">
            {debtors.map((debtor: DebtorChoice): React.ReactElement => {
              const index: number = borrowers.indexOf(debtor);
              return (
                <li key={debtor.id} className="px-3 py-2">
                  <div className="flex min-h-9 items-center gap-3">
                    <Checkbox
                      id={`${id}-${debtor.id}`}
                      checked={index >= 0}
                      onCheckedChange={(checked: boolean | "indeterminate"): void =>
                        update({
                          borrowers:
                            checked === true
                              ? [...value.borrowers, debtor.id]
                              : value.borrowers.filter((item: string): boolean => item !== debtor.id),
                        })
                      }
                    />
                    <label htmlFor={`${id}-${debtor.id}`} className="min-w-0 flex-1 truncate py-1 text-sm">
                      {debtor.name}
                    </label>
                  </div>
                  {index >= 0 ? (
                    <div className="pt-2 pb-3">
                      <LoanFields
                        value={loanOf(debtor.id)}
                        onChange={(loan: LoanValue): void =>
                          update({ loans: { ...value.loans, [debtor.id]: loan } })
                        }
                        errors={errors}
                        path={`loans.${index}`}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {borrowers.length === 0 ? (
            <FieldError className="mt-2">{errors.loans?.[0]}</FieldError>
          ) : null}
        </FieldSet>
      )}
    </Form>
  );
}
