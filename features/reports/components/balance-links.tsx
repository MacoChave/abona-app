import Link from "next/link";
import { Balance } from "@/features/accounts/components/balance";
import type { Balance as BalanceValue } from "@/features/accounts/queries";

export interface BalanceLink extends BalanceValue {
  id: string;
  href: string;
  title: string;
  detail: string;
}

/** Filas con un saldo que llevan a su detalle. */
export function BalanceLinks({ items }: { items: BalanceLink[] }): React.ReactElement {
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {items.map(({ id, href, title, detail, balance, overdue }: BalanceLink): React.ReactElement => (
        <li key={id}>
          <Link
            href={href}
            className="flex items-center gap-4 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{title}</p>
              <p className="text-sm text-muted-foreground">{detail}</p>
            </div>
            <Balance balance={balance} overdue={overdue} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
