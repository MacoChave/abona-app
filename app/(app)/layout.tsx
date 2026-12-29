import Link from "next/link";
import { Brand } from "@/components/layout/brand";
import { MainNav } from "@/components/layout/main-nav";
import { RoleSwitcher } from "@/components/layout/role-switcher";
import { UserMenu } from "@/components/layout/user-menu";
import { roleViewsFor } from "@/lib/auth/permissions";
import { requireUser, type CurrentUser } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.ReactElement> {
  // Solo arma el marco. Cada página verifica su rol: un layout no se vuelve a
  // ejecutar en cada navegación.
  const user: CurrentUser = await requireUser();
  // Con varios roles el selector comparte el encabezado y necesita menos espacio.
  const hasRoleSwitcher: boolean = roleViewsFor(user.roles).length > 1;

  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-card">
        <div
          className={cn(
            "mx-auto flex h-14 w-full max-w-4xl items-center gap-2 px-4",
            hasRoleSwitcher ? "md:gap-4" : "gap-6",
          )}
        >
          <Link href="/" className="shrink-0 rounded-md">
            <Brand compact={hasRoleSwitcher} />
          </Link>
          <RoleSwitcher roles={user.roles} />
          <MainNav roles={user.roles} />
          <div className="ml-auto shrink-0">
            <UserMenu name={user.name} username={user.username} showDrive={user.roles.includes("acreedor")} />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-4 pt-6 pb-24 md:pb-10">
        {children}
      </main>
    </>
  );
}
