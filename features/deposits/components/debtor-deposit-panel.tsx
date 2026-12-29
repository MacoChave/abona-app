"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DepositForm, type DepositTarget } from "@/features/deposits/components/deposit-form";
import type { IsoDate } from "@/lib/dates";

interface DebtorDepositPanelProps {
  targets: DepositTarget[];
  today: IsoDate;
}

export function DebtorDepositPanel({ targets, today }: DebtorDepositPanelProps): React.ReactElement {
  const router: ReturnType<typeof useRouter> = useRouter();
  return (
    <DepositForm
      targets={targets}
      targetLabel="Cuenta"
      isCreditor={false}
      today={today}
      onSaved={(): void => {
        toast.success("Depósito enviado. Queda pendiente de revisión.");
        router.push("/deudor");
        router.refresh();
      }}
    />
  );
}
