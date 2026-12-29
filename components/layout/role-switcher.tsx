"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/features/users/constants";
import { currentRole, roleViewsFor, type RoleView } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";

/** Selector de vista. Solo aparece si la persona tiene más de un rol. */
export function RoleSwitcher({ roles }: { roles: readonly Role[] }): React.ReactElement | null {
  const pathname: string = usePathname();
  const views: RoleView[] = roleViewsFor(roles);
  if (views.length < 2) return null;

  const current: Role | undefined = currentRole(roles, pathname);

  return (
    <nav aria-label="Vista" className="flex shrink-0 rounded-lg bg-muted p-1">
      {views.map((view: RoleView): React.ReactElement => {
        const isCurrent: boolean = view.role === current;
        return (
          <Link
            key={view.role}
            href={view.href}
            aria-current={isCurrent ? "true" : undefined}
            className={cn(
              "flex min-h-11 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-8 md:px-2.5 md:hover:text-foreground",
              isCurrent && "bg-card text-foreground shadow-sm",
            )}
          >
            {view.label}
          </Link>
        );
      })}
    </nav>
  );
}
