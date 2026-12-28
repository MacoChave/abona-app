import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Balance } from "@/features/accounts/components/balance";
import { DepositList } from "@/features/deposits/components/deposit-list";
import {
  listDebtorAccounts,
  listDebtorDeposits,
  type DebtorAccount,
  type DepositView,
} from "@/features/deposits/queries";
import { requireRole, type CurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Mis saldos" };

/** Saldos y estado de los depósitos. El detalle de cargos y cuotas llega en la fase 4. */
export default async function DeudorPage(): Promise<React.ReactElement> {
  const debtor: CurrentUser = await requireRole("deudor");
  const [accounts, deposits]: [DebtorAccount[], DepositView[]] = await Promise.all([
    listDebtorAccounts(debtor.id),
    listDebtorDeposits(debtor.id),
  ]);

  return (
    <>
      <PageHeader title="Mis saldos">
        {accounts.length > 0 ? (
          <Button asChild>
            <Link href="/deudor/depositar">Depositar</Link>
          </Button>
        ) : null}
      </PageHeader>
      {accounts.length > 0 ? (
        <ul className="divide-y rounded-lg border bg-card">
          {accounts.map((account: DebtorAccount): React.ReactElement => (
            <li key={account.participantId}>
              <Link
                href={`/deudor/depositar?cuenta=${account.participantId}`}
                className="flex items-center gap-4 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{account.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{account.creditorName}</p>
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
