import type { Metadata } from "next";
import { z } from "zod";
import { PageHeader } from "@/components/layout/page-header";
import { Pager } from "@/components/layout/pager";
import { AuditList } from "@/features/audit/components/audit-list";
import { listAuditEntries, type AuditPage } from "@/features/audit/service";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Bitácora" };

const pageSchema: z.ZodCatch<z.ZodCoercedNumber> = z.coerce.number().int().min(1).max(10_000).catch(1);

export default async function AuditLogPage({
  searchParams,
}: PageProps<"/admin/bitacora">): Promise<React.ReactElement> {
  await requireRole("admin");
  const page: number = pageSchema.parse((await searchParams).pagina);
  const { entries, hasMore }: AuditPage = await listAuditEntries(page);

  return (
    <>
      <PageHeader title="Bitácora" description="Quién hizo qué en la gestión de usuarios." />
      <AuditList entries={entries} />
      <Pager
        label={`Página ${page}`}
        previousHref={page > 1 ? `/admin/bitacora?pagina=${page - 1}` : null}
        nextHref={hasMore ? `/admin/bitacora?pagina=${page + 1}` : null}
      />
    </>
  );
}
