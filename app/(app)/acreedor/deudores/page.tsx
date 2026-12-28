import { UserPlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Pager } from "@/components/layout/pager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DebtorList } from "@/features/users/components/debtor-list";
import { listDebtorsSchema, type ListDebtorsFilters } from "@/features/users/schemas";
import { listDebtors, type DebtorPage } from "@/features/users/service";
import { requireRole, type CurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Deudores" };

function pageHref(q: string, page: number): string {
  return `/acreedor/deudores?${new URLSearchParams({ q, pagina: String(page) }).toString()}`;
}

export default async function DebtorsPage({
  searchParams,
}: PageProps<"/acreedor/deudores">): Promise<React.ReactElement> {
  const creditor: CurrentUser = await requireRole("acreedor");
  const filters: ListDebtorsFilters = listDebtorsSchema.parse(await searchParams);
  const { debtors, total, page, pageCount }: DebtorPage = await listDebtors(creditor.id, filters);

  return (
    <>
      <PageHeader title="Deudores" description={total === 1 ? "1 deudor" : `${total} deudores`}>
        <Button asChild>
          <Link href="/acreedor/deudores/nuevo">
            <UserPlusIcon />
            Agregar deudor
          </Link>
        </Button>
      </PageHeader>
      {total > 0 || filters.q ? (
        <Form action="/acreedor/deudores" role="search" className="flex gap-2">
          <Input
            key={filters.q}
            type="search"
            name="q"
            defaultValue={filters.q}
            placeholder="Nombre o usuario"
            aria-label="Buscar deudores"
          />
          <Button type="submit" variant="outline">
            Buscar
          </Button>
        </Form>
      ) : null}
      {total > 0 ? (
        <DebtorList debtors={debtors} />
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">
          {filters.q
            ? "Ningún deudor coincide con la búsqueda."
            : "Todavía no tienes deudores. Agrega al primero para enviarle su acceso."}
        </p>
      )}
      <Pager
        label={`Página ${page} de ${pageCount}`}
        previousHref={page > 1 ? pageHref(filters.q, page - 1) : null}
        nextHref={page < pageCount ? pageHref(filters.q, page + 1) : null}
      />
    </>
  );
}
