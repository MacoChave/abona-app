"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/features/accounts/components/form-parts";
import { DepositForm, type DepositTarget } from "@/features/deposits/components/deposit-form";
import type { IsoDate } from "@/lib/dates";

interface StatementDepositProps {
  target: DepositTarget;
  today: IsoDate;
  apiUrl: string;
}

export function StatementDeposit({ target, today, apiUrl }: StatementDepositProps): React.ReactElement {
  const router: ReturnType<typeof useRouter> = useRouter();
  return (
    <FormDialog
      trigger={<Button className="h-11 w-full sm:w-auto">Registrar un depósito</Button>}
      title="Registrar un depósito"
      description="Tu acreedor lo revisa antes de descontarlo de tu saldo."
    >
      {(close: () => void): React.ReactNode => (
        <DepositForm
          targets={[target]}
          targetLabel="Cuenta"
          isCreditor={false}
          today={today}
          apiUrl={apiUrl}
          onSaved={(): void => {
            toast.success("Depósito enviado. Queda pendiente de revisión.");
            close();
            router.refresh();
          }}
        />
      )}
    </FormDialog>
  );
}
