import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { DebtorDepositPanel } from "@/features/deposits/components/debtor-deposit-panel";
import type { DepositTarget } from "@/features/deposits/components/deposit-form";
import { listDebtorAccounts, type DebtorAccount } from "@/features/deposits/queries";
import { requireRole, type CurrentUser } from "@/lib/auth/session";
import { toIsoDate } from "@/lib/dates";

export const metadata: Metadata = { title: "Depositar" };

export default async function DepositPage({
  searchParams,
}: PageProps<"/deudor/depositar">): Promise<React.ReactElement> {
  const debtor: CurrentUser = await requireRole("deudor");
  const { cuenta, compartido }: { cuenta?: string | string[]; compartido?: string | string[] } = await searchParams;
  const targets: DepositTarget[] = (await listDebtorAccounts(debtor.id))
    .map(({ participantId, name, creditorName, balance, canAttach }: DebtorAccount): DepositTarget => ({
      id: participantId,
      label: `${name}, de ${creditorName}`,
      balance,
      canAttach,
    }))
    // La cuenta desde la que llegó va primero, que es la que el formulario trae elegida.
    .sort((a: DepositTarget, b: DepositTarget): number => Number(b.id === cuenta) - Number(a.id === cuenta));

  return (
    <div className="mx-auto max-w-md space-y-6">
      <BackLink href="/deudor" label="Mis saldos" />
      <PageHeader title="Registrar un depósito" description="Tu acreedor lo revisa antes de descontarlo de tu saldo." />
      {targets.length > 0 ? (
        <DebtorDepositPanel key={targets[0]?.id} targets={targets} today={toIsoDate(new Date())} isShared={compartido === "1"} />
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">
          No tienes cuentas activas.
        </p>
      )}
    </div>
  );
}
