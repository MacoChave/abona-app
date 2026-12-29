"use client";

import {
  ChartColumnIcon,
  HistoryIcon,
  InboxIcon,
  ReceiptTextIcon,
  UploadIcon,
  UsersIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/features/users/constants";
import {
  currentNavHref,
  currentRole,
  navItemsFor,
  roleViewsFor,
  type NavIcon,
  type NavItem,
} from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";

const ICONS: Record<NavIcon, LucideIcon> = {
  summary: ChartColumnIcon,
  users: UsersIcon,
  history: HistoryIcon,
  wallet: WalletIcon,
  receipt: ReceiptTextIcon,
  inbox: InboxIcon,
  upload: UploadIcon,
};

/**
 * Barra inferior en el teléfono, enlaces en el encabezado desde `md`.
 * Muestra solo las secciones de la vista actual (la que contiene la ruta).
 */
export function MainNav({ roles }: { roles: readonly Role[] }): React.ReactElement {
  const pathname: string = usePathname();
  const role: Role | undefined = currentRole(roles, pathname);
  const items: NavItem[] = role ? navItemsFor([role]) : [];
  const currentHref: string | undefined = currentNavHref(items, pathname);
  // Con varios roles el selector ocupa el encabezado: entre md y lg, solo texto.
  const hasRoleSwitcher: boolean = roleViewsFor(roles).length > 1;

  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] md:static md:min-w-0 md:border-0 md:bg-transparent md:pb-0"
    >
      <ul className="flex overflow-x-auto md:gap-1">
        {items.map((item: NavItem): React.ReactElement => {
          const Icon: LucideIcon = ICONS[item.icon];
          const isCurrent: boolean = item.href === currentHref;
          return (
            <li key={item.href} className="min-w-16 flex-1 md:min-w-0 md:flex-none">
              <Link
                href={item.href}
                aria-current={isCurrent ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-9 md:flex-row md:gap-2 md:rounded-md md:px-3 md:text-sm md:hover:bg-accent",
                  isCurrent && "text-primary md:bg-accent",
                )}
              >
                <Icon
                  className={cn("size-5 md:size-4", hasRoleSwitcher && "md:hidden lg:block")}
                  aria-hidden="true"
                />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
