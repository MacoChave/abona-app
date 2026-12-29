import { ReceiptLink } from "@/features/deposits/components/receipt-link";
import { DepositStatusBadge } from "@/features/deposits/components/deposit-status";
import { ReviewButtons } from "@/features/deposits/components/review-buttons";
import type { DepositView } from "@/features/deposits/queries";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

interface DepositListProps {
  deposits: DepositView[];
  /** El acreedor ve quién pagó y puede revisar; el deudor solo consulta. */
  view: "creditor" | "debtor";
  /** Falso dentro del detalle de una cuenta, donde repetir su nombre sobra. */
  showAccount?: boolean;
  /** Ruta de los depósitos. Con el enlace de un deudor lleva su token. */
  apiUrl?: string;
}

function details({ paidAt, bank, reference }: DepositView): string {
  return [formatDate(paidAt), bank, reference ? `Ref. ${reference}` : null]
    .filter((part: string | null): boolean => part !== null)
    .join(" · ");
}

export function DepositList({
  deposits,
  view,
  showAccount = true,
  apiUrl = "/api/deposits",
}: DepositListProps): React.ReactElement {
  const isCreditor: boolean = view === "creditor";
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {deposits.map((deposit: DepositView): React.ReactElement => (
        <li key={deposit.id} className="space-y-3 px-4 py-3">
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              {isCreditor || showAccount ? (
                <p className="truncate font-medium">{isCreditor ? deposit.debtorName : deposit.accountName}</p>
              ) : null}
              {isCreditor && showAccount ? (
                <p className="truncate text-sm text-muted-foreground">{deposit.accountName}</p>
              ) : null}
              <p className="text-sm break-words text-muted-foreground">{details(deposit)}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <p className="font-medium tabular-nums">{formatMoney(deposit.amount)}</p>
              <DepositStatusBadge status={deposit.status} />
            </div>
          </div>
          {deposit.reason ? <p className="text-sm break-words">Motivo: {deposit.reason}</p> : null}
          {deposit.isDuplicate ? (
            <p className="text-sm text-destructive">
              Posible repetido: coincide con otro depósito en el comprobante o en banco y referencia.
            </p>
          ) : null}
          {deposit.file || (isCreditor && ["pending", "approved"].includes(deposit.status)) ? (
            <div className="flex flex-wrap items-center gap-2">
              {deposit.file ? (
                <ReceiptLink
                  url={`${apiUrl}/${deposit.id}/file`}
                  isImage={deposit.file.isImage}
                  description={`${formatMoney(deposit.amount)} · ${details(deposit)}`}
                />
              ) : null}
              {isCreditor ? (
                <ReviewButtons
                  depositId={deposit.id}
                  status={deposit.status}
                  summary={`${formatMoney(deposit.amount)} de ${deposit.debtorName}`}
                />
              ) : null}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
