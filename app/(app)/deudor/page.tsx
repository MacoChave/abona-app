import type { Metadata } from "next";
import Link from "next/link";
import { Figure } from "@/components/layout/figure";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Balance } from "@/features/accounts/components/balance";
import { LoanProgress } from "@/features/accounts/components/loan-progress";
import { totalOwed, type Balance as BalanceValue } from "@/features/accounts/queries";
import { DepositList } from "@/features/deposits/components/deposit-list";
import {
  listDebtorAccounts,
  listDebtorDeposits,
  type DebtorAccount,
  type DepositView,
} from "@/features/deposits/queries";
import { requireRole, type CurrentUser } from "@/lib/auth/session";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Mis saldos" };

/** Saldos y estado de los depósitos. Cada cuenta lleva a sus cargos o cuotas. */
export default async function DeudorPage(): Promise<React.ReactElement> {
  const debtor: CurrentUser = await requireRole("deudor");
  const [accounts, deposits]: [DebtorAccount[], DepositView[]] = await Promise.all([
    listDebtorAccounts(debtor.id),
    listDebtorDeposits(debtor.id),
  ]);

  const total: BalanceValue = totalOwed(accounts);

  return (
    <>
      <PageHeader title="Mis saldos">
        {accounts.length > 0 ? (
          <Button asChild>
            <Link href="/deudor/depositar">Depositar</Link>
          </Button>
        ) : null}
      </PageHeader>
      {accounts.length > 1 ? (
        <dl className="flex gap-10">
          <Figure label="Debes en total" value={formatMoney(total.balance)} />
          {total.overdue > 0 ? <Figure label="Vencido" value={formatMoney(total.overdue)} isAlert /> : null}
        </dl>
      ) : null}
      {accounts.length > 0 ? (
        <ul className="divide-y rounded-lg border bg-card">
          {accounts.map((account: DebtorAccount): React.ReactElement => (
            <li key={account.participantId}>
              <Link
                href={`/deudor/cuentas/${account.participantId}`}
                className="flex items-center gap-4 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{account.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{account.creditorName}</p>
                  {account.loan ? <LoanProgress loan={account.loan} className="pt-1" /> : null}
                </div>
                <Balance balance={account.balance} overdue={account.overdue} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">
          No tienes cuentas activas.
        </p>
      )}
      {deposits.length > 0 ? (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold">Mis depósitos</h2>
            <p className="text-sm text-muted-foreground">Se descuentan de tu saldo cuando se aprueban.</p>
          </div>
          <DepositList deposits={deposits} view="debtor" />
        </section>
      ) : null}
    </>
  );
}
