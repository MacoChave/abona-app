import Link from "next/link";
import { Balance } from "@/features/accounts/components/balance";
import { ACCOUNT_TYPE_LABELS } from "@/features/accounts/constants";
import type { AccountListItem } from "@/features/accounts/queries";

function describe({ type, isMonthly, debtorCount }: AccountListItem): string {
  const kind: string = isMonthly ? "Gasto mensual" : ACCOUNT_TYPE_LABELS[type];
  return `${kind} · ${debtorCount === 1 ? "1 deudor" : `${debtorCount} deudores`}`;
}

export function AccountList({ accounts }: { accounts: AccountListItem[] }): React.ReactElement {
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {accounts.map((account: AccountListItem): React.ReactElement => (
        <li key={account.id}>
          <Link
            href={`/acreedor/cuentas/${account.id}`}
            className="flex items-center gap-4 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{account.name}</p>
              <p className="truncate text-sm text-muted-foreground">{describe(account)}</p>
            </div>
            <Balance balance={account.balance} overdue={account.overdue} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
