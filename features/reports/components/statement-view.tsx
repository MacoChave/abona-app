import { Figure } from "@/components/layout/figure";
import { InstallmentList, LoanProgress } from "@/features/accounts/components/loan-progress";
import { DepositList } from "@/features/deposits/components/deposit-list";
import { STATEMENT_DEPOSITS } from "@/features/deposits/constants";
import { StatementDeposit } from "@/features/reports/components/statement-deposit";
import type { Statement, StatementCharge } from "@/features/reports/statement";
import { formatDate, toIsoDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

/** Estado de cuenta de un deudor. `apiUrl` lleva el token cuando entra con su enlace. */
export function StatementView({
  statement,
  apiUrl,
}: {
  statement: Statement;
  apiUrl: string;
}): React.ReactElement {
  const { balance, overdue, paid, loan, charges, deposits }: Statement = statement;
  return (
    <>
      <dl className="flex flex-wrap gap-x-10 gap-y-4">
        <Figure label={balance < 0 ? "A tu favor" : "Debes"} value={formatMoney(Math.abs(balance))} />
        {overdue > 0 ? <Figure label="Vencido" value={formatMoney(overdue)} isAlert /> : null}
        {paid > 0 ? <Figure label="Abonado" value={formatMoney(paid)} /> : null}
      </dl>
      {statement.canDeposit ? (
        <StatementDeposit
          target={{
            id: statement.participantId,
            label: statement.accountName,
            balance,
            canAttach: statement.canAttach,
          }}
          today={toIsoDate(new Date())}
          apiUrl={apiUrl}
        />
      ) : null}
      {statement.isArchived ? (
        <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
          Esta cuenta está archivada y ya no recibe depósitos.
        </p>
      ) : null}

      {loan ? (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold">Cuotas</h2>
            <p className="text-sm text-muted-foreground">
              {formatMoney(loan.principal)} entregados el {formatDate(loan.disbursedAt)}
            </p>
          </div>
          {loan.installments.length > 0 ? (
            <>
              <LoanProgress loan={loan} />
              <InstallmentList installments={loan.installments} className="rounded-lg border bg-card" />
            </>
          ) : (
            <Empty>No tienes cuotas por pagar.</Empty>
          )}
        </section>
      ) : (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Cargos</h2>
          {charges.length > 0 ? (
            <ul className="divide-y rounded-lg border bg-card">
              {charges.map(({ id, concept, amount, dueDate }: StatementCharge): React.ReactElement => (
                <li key={id} className="flex items-center gap-4 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium break-words">{concept}</p>
                    <p className="text-sm text-muted-foreground">
                      {dueDate ? `Fecha límite: ${formatDate(dueDate)}` : "Sin fecha límite"}
                    </p>
                  </div>
                  <p className="font-medium tabular-nums">{formatMoney(amount)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Todavía no hay cargos.</Empty>
          )}
        </section>
      )}

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Depósitos</h2>
          <p className="text-sm text-muted-foreground">Se descuentan de tu saldo cuando se aprueban.</p>
        </div>
        {deposits.length > 0 ? (
          <DepositList deposits={deposits} view="debtor" showAccount={false} apiUrl={apiUrl} />
        ) : (
          <Empty>Todavía no hay depósitos.</Empty>
        )}
        {deposits.length === STATEMENT_DEPOSITS ? (
          <p className="text-sm text-muted-foreground">Se muestran los {STATEMENT_DEPOSITS} más recientes.</p>
        ) : null}
      </section>
    </>
  );
}

function Empty({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <p className="rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">{children}</p>
  );
}
