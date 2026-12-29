import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { AccountControls } from "@/features/accounts/components/account-controls";
import { ExpenseSections } from "@/features/accounts/components/expense-sections";
import { LoanSection } from "@/features/accounts/components/loan-section";
import type { DebtorChoice } from "@/features/accounts/components/sharing-fields";
import { ACCOUNT_TYPE_LABELS } from "@/features/accounts/constants";
import {
  getAccountDetail,
  type AccountDetail,
  type ParticipantView,
} from "@/features/accounts/queries";
import { AccountDeposits } from "@/features/deposits/components/account-deposits";
import type { DepositTarget } from "@/features/deposits/components/deposit-form";
import { listRecentDeposits, type DepositView } from "@/features/deposits/queries";
import { AccountFolder } from "@/features/drive/components/account-folder";
import { canAttach, getDriveConnection, type DriveConnection } from "@/features/drive/service";
import { listDebtorOptions, type DebtorOption } from "@/features/users/service";
import { requireRole, type CurrentUser } from "@/lib/auth/session";
import { dateInPeriod, formatDate, toIsoDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "Cuenta" };

function describe({ type, monthly, status }: AccountDetail): string {
  const archived: string = status === "archived" ? "Archivada · " : "";
  if (!monthly) return `${archived}${ACCOUNT_TYPE_LABELS[type]}`;
  const next: string =
    status === "active"
      ? `. Próximo cargo: ${formatDate(dateInPeriod(monthly.nextPeriod, monthly.day))}`
      : "";
  return `${archived}Gasto mensual de ${formatMoney(monthly.amount)}${next}`;
}

export default async function AccountPage({
  params,
}: PageProps<"/acreedor/cuentas/[id]">): Promise<React.ReactElement> {
  const creditor: CurrentUser = await requireRole("acreedor");
  const { id }: { id: string } = await params;
  const [account, options, deposits, drive]: [
    AccountDetail | null,
    DebtorOption[],
    DepositView[],
    DriveConnection,
  ] = await Promise.all([
    getAccountDetail(creditor.id, id),
    listDebtorOptions(creditor.id),
    listRecentDeposits(creditor.id, id),
    getDriveConnection(creditor.id),
  ]);
  if (!account) notFound();

  const current: DebtorChoice[] = account.participants.flatMap(
    ({ userId, name, isActive }: ParticipantView): DebtorChoice[] =>
      userId && isActive ? [{ id: userId, name }] : [],
  );
  const available: DebtorChoice[] = options
    .filter((option: DebtorOption): boolean =>
      current.every((debtor: DebtorChoice): boolean => debtor.id !== option.id),
    )
    .map(({ id: debtorId, name }: DebtorOption): DebtorChoice => ({ id: debtorId, name }));

  const targets: DepositTarget[] = account.participants
    .filter(({ isActive, balance }: ParticipantView): boolean => isActive || balance > 0)
    .map(({ id: participantId, name, balance }: ParticipantView): DepositTarget => ({
      id: participantId,
      label: name,
      balance,
      canAttach: canAttach(drive, {
        hasFolder: account.driveFolderUrl !== null,
        isMissing: account.driveFolderMissing,
      }),
    }));

  return (
    <>
      <BackLink href="/acreedor/cuentas" label="Cuentas" />
      <PageHeader title={account.name} description={describe(account)} />
      {account.description ? <p className="break-words">{account.description}</p> : null}
      <dl className="flex gap-10">
        <div>
          <dt className="text-sm text-muted-foreground">Por cobrar</dt>
          <dd className="text-3xl font-semibold tracking-tight tabular-nums">
            {formatMoney(account.balance)}
          </dd>
        </div>
        {account.overdue > 0 ? (
          <div>
            <dt className="text-sm text-muted-foreground">Vencido</dt>
            <dd className="text-3xl font-semibold tracking-tight text-destructive tabular-nums">
              {formatMoney(account.overdue)}
            </dd>
          </div>
        ) : null}
      </dl>
      <AccountControls account={account} />
      {account.type === "expense" ? (
        <ExpenseSections account={account} debtors={[...current, ...available]} />
      ) : (
        <LoanSection account={account} available={available} today={toIsoDate(new Date())} />
      )}
      <AccountFolder
        accountId={account.id}
        isEditable={account.status === "active"}
        folderUrl={account.driveFolderUrl}
        isMissing={account.driveFolderMissing}
        status={drive.status}
        email={drive.email}
      />
      <AccountDeposits
        accountId={account.id}
        deposits={deposits}
        targets={account.status === "active" ? targets : []}
        today={toIsoDate(new Date())}
      />
    </>
  );
}
