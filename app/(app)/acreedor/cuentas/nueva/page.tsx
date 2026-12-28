import type { Metadata } from "next";
import Link from "next/link";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { CreateAccountForm } from "@/features/accounts/components/create-account-form";
import { listDebtorOptions, type DebtorOption } from "@/features/users/service";
import { requireRole, type CurrentUser } from "@/lib/auth/session";
import { toIsoDate } from "@/lib/dates";

export const metadata: Metadata = { title: "Nueva cuenta" };

export default async function NewAccountPage(): Promise<React.ReactElement> {
  const creditor: CurrentUser = await requireRole("acreedor");
  const debtors: DebtorOption[] = await listDebtorOptions(creditor.id);

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <BackLink href="/acreedor/cuentas" label="Cuentas" />
      <PageHeader title="Nueva cuenta" />
      {debtors.length > 0 ? (
        <CreateAccountForm debtors={debtors} today={toIsoDate(new Date())} />
      ) : (
        <div className="space-y-4 rounded-lg border border-dashed px-4 py-10 text-center">
          <p className="text-muted-foreground">Primero agrega a la persona que te va a pagar.</p>
          <Button asChild>
            <Link href="/acreedor/deudores/nuevo">Agregar deudor</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
