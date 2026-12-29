"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/features/accounts/components/form-parts";
import { DepositForm, type DepositTarget } from "@/features/deposits/components/deposit-form";
import { DepositList } from "@/features/deposits/components/deposit-list";
import type { DepositView } from "@/features/deposits/queries";
import type { IsoDate } from "@/lib/dates";

interface AccountDepositsProps {
  accountId: string;
  deposits: DepositView[];
  /** Deudores que pueden abonar. Vacío si la cuenta está archivada. */
  targets: DepositTarget[];
  today: IsoDate;
}

export function AccountDeposits({
  accountId,
  deposits,
  targets,
  today,
}: AccountDepositsProps): React.ReactElement {
  const router: ReturnType<typeof useRouter> = useRouter();
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Depósitos</h2>
        {targets.length > 0 ? (
          <FormDialog
            trigger={<Button variant="outline">Registrar depósito</Button>}
            title="Registrar depósito"
            description="Lo que registras tú queda aprobado de una vez."
          >
            {(close: () => void): React.ReactNode => (
              <DepositForm
                targets={targets}
                targetLabel="Deudor"
                isCreditor
                today={today}
                onSaved={(): void => {
                  toast.success("Depósito registrado");
                  close();
                  router.refresh();
                }}
              />
            )}
          </FormDialog>
        ) : null}
      </div>
      {deposits.length > 0 ? (
        <>
          <DepositList deposits={deposits} view="creditor" showAccount={false} />
          <Button asChild variant="link" className="px-0">
            <Link href={`/acreedor/depositos?estado=approved&cuenta=${accountId}`}>Ver los aprobados de esta cuenta</Link>
          </Button>
        </>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">
          Todavía no hay depósitos.
        </p>
      )}
    </section>
  );
}
