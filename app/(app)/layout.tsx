import Link from "next/link";
import { Brand } from "@/components/layout/brand";
import { MainNav } from "@/components/layout/main-nav";
import { UserMenu } from "@/components/layout/user-menu";
import { navItemsFor } from "@/lib/auth/permissions";
import { requireUser, type CurrentUser } from "@/lib/auth/session";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.ReactElement> {
  // Solo arma el marco. Cada página verifica su rol: un layout no se vuelve a
  // ejecutar en cada navegación.
  const user: CurrentUser = await requireUser();

  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-card">
        <div className="mx-auto flex h-14 w-full max-w-4xl items-center gap-6 px-4">
          <Link href="/" className="rounded-md">
            <Brand />
          </Link>
          <MainNav items={navItemsFor(user.roles)} />
          <div className="ml-auto">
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
