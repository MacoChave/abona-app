import { UserPlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Pager } from "@/components/layout/pager";
import { Button } from "@/components/ui/button";
import { UserFilters } from "@/features/users/components/user-filters";
import { UserList } from "@/features/users/components/user-list";
import { listUsersSchema, type ListUsersFilters } from "@/features/users/schemas";
import { listUsers, type UserPage } from "@/features/users/service";
import { requireRole, type CurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Usuarios" };

function pageHref(filters: ListUsersFilters, page: number): string {
  const params: URLSearchParams = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.rol) params.set("rol", filters.rol);
  if (filters.estado) params.set("estado", filters.estado);
  params.set("pagina", String(page));
  return `/admin/usuarios?${params.toString()}`;
}

export default async function UsersPage({
  searchParams,
}: PageProps<"/admin/usuarios">): Promise<React.ReactElement> {
  const currentUser: CurrentUser = await requireRole("admin");
  const filters: ListUsersFilters = listUsersSchema.parse(await searchParams);
  const { users, total, page, pageCount }: UserPage = await listUsers(filters);

  return (
    <>
      <PageHeader title="Usuarios" description={total === 1 ? "1 usuario" : `${total} usuarios`}>
        <Button asChild>
          <Link href="/admin/usuarios/nuevo">
            <UserPlusIcon />
            Crear usuario
          </Link>
        </Button>
      </PageHeader>
      <UserFilters key={JSON.stringify(filters)} filters={filters} />
      <UserList users={users} currentUserId={currentUser.id} />
      <Pager
        label={`Página ${page} de ${pageCount}`}
        previousHref={page > 1 ? pageHref(filters, page - 1) : null}
        nextHref={page < pageCount ? pageHref(filters, page + 1) : null}
      />
    </>
  );
}
