import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { CreateDebtorPanel } from "@/features/users/components/create-debtor-panel";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Agregar deudor" };

export default async function NewDebtorPage(): Promise<React.ReactElement> {
  await requireRole("acreedor");

  return (
    <div className="mx-auto max-w-md space-y-6">
      <BackLink href="/acreedor/deudores" label="Deudores" />
      <CreateDebtorPanel />
    </div>
  );
}
