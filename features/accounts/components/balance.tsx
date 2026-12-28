import type { Balance as BalanceValue } from "@/features/accounts/queries";
import { formatMoney } from "@/lib/money";

/** Saldo a la derecha de una fila, con lo vencido o el saldo a favor debajo. */
export function Balance({ balance, overdue }: BalanceValue): React.ReactElement {
  return (
    <div className="shrink-0 text-right tabular-nums">
      <p className="font-medium">{formatMoney(Math.max(0, balance))}</p>
      {overdue > 0 ? (
        <p className="text-sm text-destructive">{formatMoney(overdue)} vencido</p>
      ) : null}
      {balance < 0 ? (
        <p className="text-sm text-muted-foreground">{formatMoney(-balance)} a favor</p>
      ) : null}
    </div>
  );
}
