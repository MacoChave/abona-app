import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CreateUserPanel } from "@/features/users/components/create-user-panel";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Crear usuario" };

export default async function NewUserPage(): Promise<React.ReactElement> {
  await requireRole("admin");

  return (
    <div className="mx-auto max-w-md space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href="/admin/usuarios">
          <ArrowLeftIcon />
          Usuarios
        </Link>
      </Button>
      <CreateUserPanel />
    </div>
  );
}
