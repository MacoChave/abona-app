import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Por cobrar" };

export default async function AcreedorPage(): Promise<React.ReactElement> {
  await requireRole("acreedor");
  return <PageHeader title="Por cobrar" description="Aquí verás tus cuentas en común y lo que te deben. Se habilita en la siguiente fase." />;
}
