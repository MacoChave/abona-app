import { ROLES, type Role } from "@/features/users/constants";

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

/** Una vista por rol: lo que muestra el selector cuando la persona tiene varios roles. */
export interface RoleView {
  role: Role;
  label: string;
  /** Primera sección del rol en NAV_ITEMS. */
  href: string;
}

const ROLE_VIEW_LABELS: Record<Role, string> = {
  admin: "Admin",
  acreedor: "Me deben",
  deudor: "Debo",
};

/** Área de cada rol: la ruta que la contiene pertenece a esa vista. */
const ROLE_AREAS: Record<Role, string> = {
  admin: "/admin",
  acreedor: "/acreedor",
  deudor: "/deudor",
};

/** Vistas de los roles de la persona, en el orden de ROLES. */
export function roleViewsFor(roles: readonly Role[]): RoleView[] {
  return ROLES.flatMap((role: Role): RoleView[] => {
    const firstItem: NavItem | undefined = NAV_ITEMS.find(
      (item: NavItem): boolean => item.role === role,
    );
    if (!roles.includes(role) || !firstItem) {
      return [];
    }
    return [{ role, label: ROLE_VIEW_LABELS[role], href: firstItem.href }];
  });
}

/**
 * Rol de la vista que contiene la ruta, solo si la persona lo tiene.
 * Si no, su primer rol según ROLES.
 */
export function currentRole(roles: readonly Role[], pathname: string): Role | undefined {
  const inArea: Role | undefined = ROLES.find((role: Role): boolean => {
    const area: string = ROLE_AREAS[role];
    return roles.includes(role) && (pathname === area || pathname.startsWith(`${area}/`));
  });
  return inArea ?? ROLES.find((role: Role): boolean => roles.includes(role));
}
