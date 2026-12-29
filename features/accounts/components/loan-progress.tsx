import {
  FREQUENCY_LABELS,
  INSTALLMENT_STATUS_LABELS,
  type InstallmentStatus,
} from "@/features/accounts/constants";
import type { InstallmentView, LoanView } from "@/features/accounts/queries";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

const STATUS_CLASSES: Record<InstallmentStatus, string> = {
  paid: "text-primary",
  partial: "text-foreground",
  pending: "text-muted-foreground",
  overdue: "text-destructive",
};

/** Cuotas pagadas y la siguiente por pagar. */
export function LoanProgress({
  loan: { installments, frequency },
  className,
}: {
  loan: LoanView;
  className?: string;
}): React.ReactElement {
  const unpaid: InstallmentView[] = installments.filter(
    ({ status }: InstallmentView): boolean => status !== "paid",
  );
  const next: InstallmentView | undefined = unpaid[0];
  return (
    <p className={cn("text-sm", className)}>
      {installments.length - unpaid.length} de {installments.length} cuotas pagadas · {FREQUENCY_LABELS[frequency]}
      {next ? (
        <span className="block text-muted-foreground">
          {next.status === "overdue" ? "Cuota atrasada" : "Próxima cuota"}: {formatMoney(next.amount - next.paid)} el{" "}
          {formatDate(next.dueDate)}
        </span>
      ) : null}
    </p>
  );
}

export function InstallmentList({
  installments,
  className,
}: {
  installments: InstallmentView[];
  className?: string;
}): React.ReactElement {
  return (
    <ol className={cn("divide-y", className)}>
      {installments.map((item: InstallmentView): React.ReactElement => (
        <li key={item.id} className="flex items-center gap-3 px-4 py-2 text-sm">
          <span className="w-7 text-muted-foreground tabular-nums">{item.number}</span>
          <span className="flex-1">{formatDate(item.dueDate)}</span>
          <span className={cn(STATUS_CLASSES[item.status])}>{INSTALLMENT_STATUS_LABELS[item.status]}</span>
          <span className="w-24 text-right tabular-nums">{formatMoney(item.amount)}</span>
        </li>
      ))}
    </ol>
  );
}
