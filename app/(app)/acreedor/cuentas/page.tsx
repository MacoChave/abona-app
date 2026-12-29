import { InboxIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Pager } from "@/components/layout/pager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AccountList } from "@/features/accounts/components/account-list";
import {
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_STATUSES,
  type AccountStatus,
} from "@/features/accounts/constants";
import { listAccounts, type AccountPage } from "@/features/accounts/queries";
import { listAccountsSchema, type ListAccountsFilters } from "@/features/accounts/schemas";
import { countPendingDeposits } from "@/features/deposits/queries";
import { requireRole, type CurrentUser } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Cuentas" };

function pageHref(filters: ListAccountsFilters, page: number): string {
  const { estado, q }: ListAccountsFilters = filters;
  return `/acreedor/cuentas?${new URLSearchParams({ estado, q, pagina: String(page) }).toString()}`;
}

function emptyMessage({ estado, q }: ListAccountsFilters): string {
  if (q) return "Ninguna cuenta coincide con la búsqueda.";
  if (estado === "archived") return "No tienes cuentas archivadas.";
  return "Todavía no tienes cuentas activas. Crea una para repartir un gasto o llevar un préstamo.";
}

export default async function AccountsPage({
  searchParams,
}: PageProps<"/acreedor/cuentas">): Promise<React.ReactElement> {
  const creditor: CurrentUser = await requireRole("acreedor");
  const filters: ListAccountsFilters = listAccountsSchema.parse(await searchParams);
  const [{ accounts, total, page, pageCount }, pending]: [AccountPage, number] = await Promise.all([
    listAccounts(creditor.id, filters),
    countPendingDeposits(creditor.id),
  ]);

  return (
    <>
      <PageHeader title="Cuentas" description={total === 1 ? "1 cuenta" : `${total} cuentas`}>
        <Button asChild>
          <Link href="/acreedor/cuentas/nueva">
            <PlusIcon />
            Nueva cuenta
          </Link>
        </Button>
      </PageHeader>
      {pending > 0 ? (
        <Link
          href="/acreedor/depositos"
          className="flex min-h-12 items-center gap-3 rounded-lg border bg-card px-4 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <InboxIcon className="size-4 text-primary" aria-hidden="true" />
          {pending === 1 ? "1 depósito por revisar" : `${pending} depósitos por revisar`}
        </Link>
      ) : null}
      <nav aria-label="Estado de las cuentas" className="flex gap-1 rounded-lg bg-muted p-1 sm:w-fit">
        {ACCOUNT_STATUSES.map((status: AccountStatus): React.ReactElement => (
          <Link
            key={status}
            href={`/acreedor/cuentas?estado=${status}`}
            aria-current={status === filters.estado ? "page" : undefined}
            className={cn(
              "flex min-h-9 flex-1 items-center justify-center rounded-md px-4 text-sm font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              status === filters.estado && "bg-card text-foreground shadow-xs",
            )}
          >
            {ACCOUNT_STATUS_LABELS[status]}
          </Link>
        ))}
      </nav>
      {total > 0 || filters.q ? (
        <Form action="/acreedor/cuentas" role="search" className="flex gap-2">
          <input type="hidden" name="estado" value={filters.estado} />
          <Input
            key={filters.q}
            type="search"
            name="q"
            defaultValue={filters.q}
            placeholder="Nombre de la cuenta"
            aria-label="Buscar cuentas"
          />
          <Button type="submit" variant="outline">
            Buscar
          </Button>
        </Form>
      ) : null}
      {total > 0 ? (
        <AccountList accounts={accounts} />
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">
          {emptyMessage(filters)}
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
