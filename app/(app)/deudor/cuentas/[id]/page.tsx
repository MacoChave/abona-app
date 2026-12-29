import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { ACCOUNT_TYPE_LABELS } from "@/features/accounts/constants";
import { StatementView } from "@/features/reports/components/statement-view";
import { getDebtorStatement, type Statement } from "@/features/reports/statement";
import { requireRole, type CurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Mi cuenta" };

export default async function DebtorAccountPage({
  params,
}: PageProps<"/deudor/cuentas/[id]">): Promise<React.ReactElement> {
  const debtor: CurrentUser = await requireRole("deudor");
  const { id }: { id: string } = await params;
  const statement: Statement | null = await getDebtorStatement(debtor.id, id);
  if (!statement) notFound();

  return (
    <>
      <BackLink href="/deudor" label="Mis saldos" />
      <PageHeader
        title={statement.accountName}
        description={`${ACCOUNT_TYPE_LABELS[statement.type]} con ${statement.creditorName}`}
      />
      <StatementView statement={statement} apiUrl="/api/deposits" />
    </>
  );
}
