import { DownloadIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Figure } from "@/components/layout/figure";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ACCOUNT_TYPE_LABELS } from "@/features/accounts/constants";
import { PendingDepositsLink } from "@/features/deposits/components/pending-deposits-link";
import { countPendingDeposits } from "@/features/deposits/queries";
import { BalanceLinks, type BalanceLink } from "@/features/reports/components/balance-links";
import {
  getCreditorSummary,
  type AccountBalance,
  type CreditorSummary,
  type PortfolioRow,
} from "@/features/reports/summary";
import { requireRole, type CurrentUser } from "@/lib/auth/session";
import { formatPeriod } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Resumen" };

export default async function CreditorSummaryPage(): Promise<React.ReactElement> {
  const creditor: CurrentUser = await requireRole("acreedor");
  const [summary, pending]: [CreditorSummary, number] = await Promise.all([
    getCreditorSummary(creditor.id),
    countPendingDeposits(creditor.id),
  ]);
  const { overdueInstallments, accounts, late }: CreditorSummary = summary;

  return (
    <>
      <PageHeader title="Resumen" description="De tus cuentas activas">
        <Button asChild variant="outline">
          {/* Es una descarga: Link intentaría navegar. */}
          <a href="/api/reports/accounts.csv" download>
            <DownloadIcon />
            Descargar CSV
          </a>
        </Button>
      </PageHeader>
      <PendingDepositsLink count={pending} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5 [&_dd]:text-2xl sm:[&_dd]:text-3xl">
        <Figure label="Por cobrar" value={formatMoney(summary.balance)} />
        <Figure label={`Cobrado: ${formatPeriod(summary.period).toLowerCase()}`} value={formatMoney(summary.collected)} />
        <Figure label="Vencido" value={formatMoney(summary.overdue)} isAlert={summary.overdue > 0} />
        <Figure label="Préstamos por recuperar" value={formatMoney(summary.loanBalance)} />
      </dl>

      {late.length > 0 ? (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold">Deudores atrasados</h2>
            {overdueInstallments > 0 ? (
              <p className="text-sm text-muted-foreground">
                {overdueInstallments === 1 ? "1 cuota de préstamo vencida" : `${overdueInstallments} cuotas de préstamo vencidas`}
              </p>
            ) : null}
          </div>
          <BalanceLinks
            items={late.map(
              ({ participantId, accountId, accountName, debtorName, balance, overdue }: PortfolioRow): BalanceLink => ({
                id: participantId,
                href: `/acreedor/cuentas/${accountId}`,
                title: debtorName,
                detail: accountName,
                balance,
                overdue,
              }),
            )}
          />
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Pendiente por cuenta</h2>
        {accounts.length > 0 ? (
          <BalanceLinks
            items={accounts.map(
              ({ id, name, type, balance, overdue }: AccountBalance): BalanceLink => ({
                id,
                href: `/acreedor/cuentas/${id}`,
                title: name,
                detail: ACCOUNT_TYPE_LABELS[type],
                balance,
                overdue,
              }),
            )}
          />
        ) : (
          <div className="space-y-4 rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">
            <p>
              {summary.hasAccounts
                ? "Nadie te debe en este momento."
                : "Todavía no tienes cuentas activas. Crea una para repartir un gasto o llevar un préstamo."}
            </p>
            {summary.hasAccounts ? null : (
              <Button asChild>
                <Link href="/acreedor/cuentas/nueva">
                  <PlusIcon />
                  Nueva cuenta
                </Link>
              </Button>
            )}
          </div>
        )}
      </section>
    </>
  );
}
