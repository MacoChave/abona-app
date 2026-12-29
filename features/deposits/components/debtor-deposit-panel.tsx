"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DepositForm, type DepositTarget } from "@/features/deposits/components/deposit-form";
import { clearSharedFile, takeSharedFile } from "@/features/pwa/shared-file";
import type { IsoDate } from "@/lib/dates";

interface DebtorDepositPanelProps {
  targets: DepositTarget[];
  today: IsoDate;
  /** Llegó al compartir un archivo desde otra aplicación. */
  isShared: boolean;
}

export function DebtorDepositPanel({ targets, today, isShared }: DebtorDepositPanelProps): React.ReactElement {
  const router: ReturnType<typeof useRouter> = useRouter();
  // undefined mientras se lee lo compartido.
  const [sharedFile, setSharedFile]: [File | null | undefined, (value: File | null) => void] = useState<
    File | null | undefined
  >(isShared ? undefined : null);

  useEffect((): void => {
    if (!isShared) {
      void clearSharedFile();
      return;
    }
    takeSharedFile()
      .catch((): null => null)
      .then((file: File | null): void => {
        setSharedFile(file);
        // Al recargar ya no hay archivo que recibir.
        window.history.replaceState(null, "", "/deudor/depositar");
      });
  }, [isShared]);

  if (sharedFile === undefined) return <p className="text-muted-foreground">Abriendo el comprobante…</p>;
  return (
    <>
      {isShared && !sharedFile ? (
        <Alert>
          <AlertDescription>No se recibió el archivo. Adjúntalo aquí.</AlertDescription>
        </Alert>
      ) : null}
      <DepositForm
        initialFile={sharedFile}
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
    </>
  );
}
