"use client";

import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  FULL_PERCENT,
  SPLIT_LABELS,
  SPLIT_TYPES,
  type SplitType,
} from "@/features/accounts/constants";
import { splitExpense, sum, type SplitResult } from "@/features/accounts/rules";
import type { SharingInput } from "@/features/accounts/schemas";
import type { FieldErrors } from "@/lib/action-result";
import { formatMoney, formatPercent, parseHundredths } from "@/lib/money";

export interface DebtorChoice {
  id: string;
  name: string;
}

export interface SharingValue {
  split: SplitType;
  /** El acreedor paga una parte. Con monto fijo no se usa. */
  includesCreditor: boolean;
  selected: string[];
  /** Texto de cada campo, por deudor. */
  shares: Record<string, string>;
}

/** Los deudores elegidos en el orden en que se muestran, que es el orden de alta. */
function selectedIn(debtors: readonly DebtorChoice[], value: SharingValue): DebtorChoice[] {
  return debtors.filter(({ id }: DebtorChoice): boolean => value.selected.includes(id));
}

export function toSharingInput(debtors: readonly DebtorChoice[], value: SharingValue): SharingInput {
  const selected: DebtorChoice[] = selectedIn(debtors, value);
  if (value.split === "equal") {
    return {
      split: "equal",
      includesCreditor: value.includesCreditor,
      participants: selected.map(({ id }: DebtorChoice): { userId: string } => ({ userId: id })),
    };
  }
  const participants: { userId: string; share: string }[] = selected.map(
    ({ id }: DebtorChoice): { userId: string; share: string } => ({
      userId: id,
      share: value.shares[id] ?? "",
    }),
  );
  return value.split === "fixed"
    ? { split: "fixed", participants }
    : { split: "percent", includesCreditor: value.includesCreditor, participants };
}

interface SharingFieldsProps {
  debtors: readonly DebtorChoice[];
  value: SharingValue;
  onChange: (value: SharingValue) => void;
  /** Total a repartir en centavos, si ya se conoce: muestra cuánto le toca a cada quien. */
  total: number | null;
  errors: FieldErrors;
}

export function SharingFields({
  debtors,
  value,
  onChange,
  total,
  errors,
}: SharingFieldsProps): React.ReactElement {
  const id: string = useId();
  const { split, shares, includesCreditor }: SharingValue = value;
  const selected: DebtorChoice[] = selectedIn(debtors, value);
  const numbers: number[] = selected.map(
    (debtor: DebtorChoice): number => parseHundredths(shares[debtor.id] ?? "") ?? 0,
  );
  const sharesTotal: number = sum(numbers);
  const canPreview: boolean =
    total !== null &&
    selected.length > 0 &&
    (split === "equal" ||
      (split === "percent" &&
        numbers.every((share: number): boolean => share > 0) &&
        (includesCreditor ? sharesTotal < FULL_PERCENT : sharesTotal === FULL_PERCENT)));
  const result: SplitResult | null = canPreview
    ? splitExpense(total ?? 0, { split, shares: numbers, includesCreditor })
    : null;
  const preview: number[] = result?.debtors ?? [];

  return (
    <>
      <Field>
        <FieldLabel htmlFor={`${id}-split`}>Reparto</FieldLabel>
        <div className="*:w-full">
          <NativeSelect
            id={`${id}-split`}
            value={split}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>): void =>
              // Un porcentaje no sirve como monto: al cambiar de reparto se empieza de cero.
              onChange({ ...value, split: event.target.value as SplitType, shares: {} })
            }
          >
            {SPLIT_TYPES.map((type: SplitType): React.ReactElement => (
              <NativeSelectOption key={type} value={type}>
                {SPLIT_LABELS[type]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </Field>
      <FieldSet className="min-w-0 gap-0">
        <FieldLegend variant="label">Deudores</FieldLegend>
        <ul className="divide-y rounded-lg border bg-card">
          {debtors.map((debtor: DebtorChoice): React.ReactElement => {
            const index: number = selected.indexOf(debtor);
            const isSelected: boolean = index >= 0;
            const error: string | undefined = isSelected
              ? errors[`sharing.participants.${index}.share`]?.[0]
              : undefined;
            return (
              <li key={debtor.id} className="px-3 py-2">
                <div className="flex min-h-9 items-center gap-3">
                  <Checkbox
                    id={`${id}-${debtor.id}`}
                    checked={isSelected}
                    onCheckedChange={(checked: boolean | "indeterminate"): void =>
                      onChange({
                        ...value,
                        selected:
                          checked === true
                            ? [...value.selected, debtor.id]
                            : value.selected.filter((item: string): boolean => item !== debtor.id),
                      })
                    }
                  />
                  <label htmlFor={`${id}-${debtor.id}`} className="min-w-0 flex-1 truncate py-1 text-sm">
                    {debtor.name}
                  </label>
                  {isSelected && preview.length > 0 ? (
                    <span className="text-sm text-muted-foreground tabular-nums">
                      {formatMoney(preview[index] ?? 0)}
                    </span>
                  ) : null}
                  {isSelected && split !== "equal" ? (
                    <div className="relative w-28 shrink-0">
                      <Input
                        value={shares[debtor.id] ?? ""}
                        inputMode="decimal"
                        placeholder="0.00"
                        aria-label={`${split === "fixed" ? "Monto" : "Porcentaje"} de ${debtor.name}`}
                        aria-invalid={Boolean(error)}
                        className="pr-7 text-right tabular-nums"
                        onChange={(event: React.ChangeEvent<HTMLInputElement>): void =>
                          onChange({ ...value, shares: { ...shares, [debtor.id]: event.target.value } })
                        }
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
                      >
                        {split === "fixed" ? "Q" : "%"}
                      </span>
                    </div>
                  ) : null}
                </div>
                <FieldError>{error}</FieldError>
              </li>
            );
          })}
          {split === "fixed" ? null : (
            <li className="flex min-h-9 items-center gap-3 px-3 py-2">
              <Checkbox
                id={`${id}-creditor`}
                checked={includesCreditor}
                onCheckedChange={(checked: boolean | "indeterminate"): void =>
                  onChange({ ...value, includesCreditor: checked === true })
                }
              />
              <label htmlFor={`${id}-creditor`} className="min-w-0 flex-1 py-1 text-sm">
                Yo también pago una parte
              </label>
              {includesCreditor && result ? (
                <span className="text-sm text-muted-foreground tabular-nums">
                  {formatMoney(result.creditor)}
                </span>
              ) : null}
            </li>
          )}
        </ul>
        {split !== "equal" && selected.length > 0 ? (
          <p className="mt-2 text-right text-sm text-muted-foreground tabular-nums">
            {split === "fixed"
              ? `Total: ${formatMoney(sharesTotal)}`
              : includesCreditor
                ? `Deudores: ${formatPercent(sharesTotal)}. Tu parte: ${formatPercent(Math.max(0, FULL_PERCENT - sharesTotal))}`
                : `Suma: ${formatPercent(sharesTotal)} de 100%`}
          </p>
        ) : null}
        <FieldError className="mt-2">{errors["sharing.participants"]?.[0]}</FieldError>
      </FieldSet>
    </>
  );
}
