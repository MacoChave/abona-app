import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Mis saldos" };

export default async function DeudorPage(): Promise<React.ReactElement> {
  await requireRole("deudor");
  return <PageHeader title="Mis saldos" description="Aquí verás lo que debes y tus depósitos. Se habilita en una fase próxima." />;
}
