import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Pager } from "@/components/layout/pager";
import { DepositList } from "@/features/deposits/components/deposit-list";
import { DEPOSIT_STATUSES, type DepositStatus } from "@/features/deposits/constants";
import { listDeposits, type DepositPage } from "@/features/deposits/queries";
import { listDepositsSchema, type ListDepositsFilters } from "@/features/deposits/schemas";
import { requireRole, type CurrentUser } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Depósitos" };

const TAB_LABELS: Record<DepositStatus, string> = {
  pending: "Por revisar",
  approved: "Aprobados",
  rejected: "Rechazados",
  voided: "Anulados",
};

const EMPTY_MESSAGES: Record<DepositStatus, string> = {
  pending: "No hay depósitos por revisar.",
  approved: "Todavía no hay depósitos aprobados.",
  rejected: "No hay depósitos rechazados.",
  voided: "No hay depósitos anulados.",
};

function pageHref({ estado, cuenta }: Pick<ListDepositsFilters, "estado" | "cuenta">, page: number = 1): string {
  const params: URLSearchParams = new URLSearchParams({ estado });
  if (cuenta) params.set("cuenta", cuenta);
  if (page > 1) params.set("pagina", String(page));
  return `/acreedor/depositos?${params.toString()}`;
}

export default async function DepositsPage({
  searchParams,
}: PageProps<"/acreedor/depositos">): Promise<React.ReactElement> {
  const creditor: CurrentUser = await requireRole("acreedor");
  const filters: ListDepositsFilters = listDepositsSchema.parse(await searchParams);
  const { deposits, page, pageCount, accountName }: DepositPage = await listDeposits(creditor.id, filters);

  return (
    <>
      <PageHeader title="Depósitos" description={accountName ? `Solo de ${accountName}` : undefined}>
        {filters.cuenta ? (
          <Link
            href={pageHref({ estado: filters.estado, cuenta: "" })}
            className="shrink-0 text-sm font-medium text-primary underline underline-offset-4"
          >
            Ver todas las cuentas
          </Link>
        ) : null}
      </PageHeader>
      <nav aria-label="Estado de los depósitos" className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
        {DEPOSIT_STATUSES.map((status: DepositStatus): React.ReactElement => (
          <Link
            key={status}
            href={pageHref({ estado: status, cuenta: filters.cuenta })}
            aria-current={status === filters.estado ? "page" : undefined}
            className={cn(
              "flex min-h-9 items-center justify-center rounded-md px-1 text-center text-xs font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:text-sm",
              status === filters.estado && "bg-card text-foreground shadow-xs",
            )}
          >
            {TAB_LABELS[status]}
          </Link>
        ))}
      </nav>
      {deposits.length > 0 ? (
        <DepositList deposits={deposits} view="creditor" />
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">
          {EMPTY_MESSAGES[filters.estado]}
        </p>
      )}
      <Pager
        label={`Página ${page} de ${pageCount}`}
        previousHref={page > 1 ? pageHref(filters, page - 1) : null}
        nextHref={page < pageCount ? pageHref(filters, page + 1) : null}
      />
    </>
  );
}
