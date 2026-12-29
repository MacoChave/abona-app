import type { Role } from "@/features/users/constants";

export type NavIcon = "summary" | "users" | "history" | "wallet" | "receipt" | "inbox" | "upload";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  role: Role;
  /** Solo se marca en esa página, no en sus subrutas. */
  isExact?: boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  { href: "/admin/usuarios", label: "Usuarios", icon: "users", role: "admin" },
  { href: "/admin/bitacora", label: "Bitácora", icon: "history", role: "admin" },
  { href: "/acreedor", label: "Resumen", icon: "summary", role: "acreedor", isExact: true },
  { href: "/acreedor/cuentas", label: "Cuentas", icon: "wallet", role: "acreedor" },
  { href: "/acreedor/depositos", label: "Depósitos", icon: "inbox", role: "acreedor" },
  { href: "/acreedor/deudores", label: "Deudores", icon: "users", role: "acreedor" },
  { href: "/deudor", label: "Mis saldos", icon: "receipt", role: "deudor" },
  { href: "/deudor/depositar", label: "Depositar", icon: "upload", role: "deudor" },
];

export function navItemsFor(roles: readonly Role[]): NavItem[] {
  return NAV_ITEMS.filter((item: NavItem): boolean => roles.includes(item.role));
}

export function homePathFor(roles: readonly Role[]): string {
  return navItemsFor(roles)[0]?.href ?? "/login";
}

/** La ruta más específica gana: una subruta no marca también a su sección superior. */
export function currentNavHref(items: readonly NavItem[], pathname: string): string | undefined {
  return items
    .filter(
      ({ href, isExact }: NavItem): boolean =>
        pathname === href || (!isExact && pathname.startsWith(`${href}/`)),
    )
    .map((item: NavItem): string => item.href)
    .sort((a: string, b: string): number => b.length - a.length)[0];
}
