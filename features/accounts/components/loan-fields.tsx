"use client";

import { useId } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { MoneyField, TextField } from "@/features/accounts/components/form-parts";
import {
  FREQUENCIES,
  FREQUENCY_LABELS,
  MAX_INSTALLMENTS,
  type Frequency,
} from "@/features/accounts/constants";
import { buildInstallments, nextFortnight, type PlannedInstallment } from "@/features/accounts/rules";
import type { FieldErrors } from "@/lib/action-result";
import { addMonths, dateInPeriod, dateParts, formatDate, isIsoDate, periodOf, type IsoDate } from "@/lib/dates";
import { formatMoney, parseHundredths } from "@/lib/money";

export interface PlanValue {
  installments: string;
  frequency: Frequency;
  firstDueDate: IsoDate;
}

export interface LoanValue extends PlanValue {
  principal: string;
  disbursedAt: IsoDate;
}

/** Un mes después de hoy, como punto de partida. */
export function defaultPlan(today: IsoDate): PlanValue {
  return {
    installments: "",
    frequency: "monthly",
    firstDueDate: dateInPeriod(addMonths(periodOf(today), 1), dateParts(today).day),
  };
}

export function defaultLoan(today: IsoDate): LoanValue {
  return { ...defaultPlan(today), principal: "", disbursedAt: today };
}

/** Quincenal se cobra el 15 y el 30: propone la fecha que sigue, que se puede cambiar. */
export function withFrequency<T extends PlanValue>(plan: T, frequency: Frequency): T {
  const { firstDueDate }: PlanValue = plan;
  return {
    ...plan,
    frequency,
    firstDueDate:
      frequency === "biweekly" && isIsoDate(firstDueDate)
        ? nextFortnight(firstDueDate)
        : firstDueDate,
  };
}

/** "3 cuotas: 1 de Q333.34 y 2 de Q333.33. Última: 15 mar 2027". */
function describePlan(principal: number | null, plan: PlanValue): string | null {
  const count: number = Number(plan.installments);
  if (
    !principal ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_INSTALLMENTS ||
    principal < count ||
    !isIsoDate(plan.firstDueDate)
  ) {
    return null;
  }
  const items: PlannedInstallment[] = buildInstallments(principal, { ...plan, installments: count });
  const first: number = items[0]?.amount ?? 0;
  const last: PlannedInstallment | undefined = items.at(-1);
  if (!last) return null;
  const higher: number = items.filter(
    ({ amount }: PlannedInstallment): boolean => amount === first,
  ).length;
  const amounts: string =
    higher === count
      ? `${count} de ${formatMoney(first)}`
      : `${higher} de ${formatMoney(first)} y ${count - higher} de ${formatMoney(last.amount)}`;
  return `${count === 1 ? "Cuota" : "Cuotas"}: ${amounts}. Última: ${formatDate(last.dueDate)}.`;
}

interface PlanFieldsProps<T extends PlanValue> {
  value: T;
  onChange: (value: T) => void;
  /** Centavos que se dividen en cuotas. */
  principal: number | null;
  errorFor: (field: string) => string | undefined;
}

export function PlanFields<T extends PlanValue>({
  value,
  onChange,
  principal,
  errorFor,
}: PlanFieldsProps<T>): React.ReactElement {
  const id: string = useId();
  const summary: string | null = describePlan(principal, value);
  return (
    <>
      <div className="grid grid-cols-2 items-start gap-3">
        <TextField
          label="Cuotas"
          inputMode="numeric"
          value={value.installments}
          error={errorFor("installments")}
          onValueChange={(installments: string): void => onChange({ ...value, installments })}
        />
        <Field>
          <FieldLabel htmlFor={id}>Frecuencia</FieldLabel>
          <div className="*:w-full">
            <NativeSelect
              id={id}
              value={value.frequency}
              onChange={(event: React.ChangeEvent<HTMLSelectElement>): void =>
                onChange(withFrequency(value, event.target.value as Frequency))
              }
            >
              {FREQUENCIES.map((frequency: Frequency): React.ReactElement => (
                <NativeSelectOption key={frequency} value={frequency}>
                  {FREQUENCY_LABELS[frequency]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </Field>
      </div>
      <TextField
        label="Primer vencimiento"
        type="date"
        value={value.firstDueDate}
        error={errorFor("firstDueDate")}
        hint={value.frequency === "biweekly" ? "Quincenal: una cuota el 15 y otra el 30." : undefined}
        onValueChange={(firstDueDate: string): void => onChange({ ...value, firstDueDate })}
      />
      <p aria-live="polite" className="text-sm font-medium empty:hidden">
        {summary}
      </p>
    </>
  );
}

interface LoanFieldsProps {
  value: LoanValue;
  onChange: (value: LoanValue) => void;
  errors: FieldErrors;
  /** Ruta del préstamo en el formulario, por ejemplo "loans.0". */
  path: string;
}

export function LoanFields({ value, onChange, errors, path }: LoanFieldsProps): React.ReactElement {
  const errorFor: (field: string) => string | undefined = (field: string): string | undefined =>
    errors[`${path}.${field}`]?.[0];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 items-start gap-3">
        <MoneyField
          label="Monto prestado"
          value={value.principal}
          error={errorFor("principal")}
          onValueChange={(principal: string): void => onChange({ ...value, principal })}
        />
        <TextField
          label="Entregado el"
          type="date"
          value={value.disbursedAt}
          error={errorFor("disbursedAt")}
          onValueChange={(disbursedAt: string): void => onChange({ ...value, disbursedAt })}
        />
      </div>
      <PlanFields
        value={value}
        onChange={onChange}
        principal={parseHundredths(value.principal)}
        errorFor={errorFor}
      />
    </div>
  );
}
