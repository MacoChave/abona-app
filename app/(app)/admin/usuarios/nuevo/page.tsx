import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { CreateUserPanel } from "@/features/users/components/create-user-panel";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Crear usuario" };

export default async function NewUserPage(): Promise<React.ReactElement> {
  await requireRole("admin");

  return (
    <div className="mx-auto max-w-md space-y-6">
      <BackLink href="/admin/usuarios" label="Usuarios" />
      <CreateUserPanel />
    </div>
  );
}
