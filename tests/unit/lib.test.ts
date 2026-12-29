import { describe, expect, it } from "vitest";
import { getAuthErrorMessage } from "@/lib/auth/errors";
import {
  currentNavHref,
  currentRole,
  homePathFor,
  navItemsFor,
  roleViewsFor,
  type NavItem,
  type RoleView,
} from "@/lib/auth/permissions";
import { formatDateTime } from "@/lib/format";
import { toSearchRegex } from "@/lib/search";

describe("toSearchRegex", (): void => {
  it("ignora mayúsculas y tildes en ambos sentidos", (): void => {
    expect(toSearchRegex("jose").test("José Núñez")).toBe(true);
    expect(toSearchRegex("NÚÑEZ").test("Jose Nunez")).toBe(true);
  });

  it("trata los caracteres especiales como texto", (): void => {
    expect(toSearchRegex(".*").test("Ana")).toBe(false);
    expect(toSearchRegex("ana+1@").test("ana+1@correo.com")).toBe(true);
  });
});

describe("permisos de navegación", (): void => {
  it("muestra solo las secciones de los roles de la persona", (): void => {
    const hrefs: string[] = navItemsFor(["deudor", "acreedor"]).map(
      (item: NavItem): string => item.href,
    );
    expect(hrefs).toEqual([
      "/acreedor",
      "/acreedor/cuentas",
      "/acreedor/depositos",
      "/acreedor/deudores",
      "/deudor",
      "/deudor/depositar",
    ]);
  });

  it("marca solo la sección más específica", (): void => {
    const items: NavItem[] = navItemsFor(["acreedor"]);
    expect(currentNavHref(items, "/acreedor/cuentas/nueva")).toBe("/acreedor/cuentas");
    expect(currentNavHref(items, "/acreedor/deudores/nuevo")).toBe("/acreedor/deudores");
    expect(currentNavHref(items, "/acreedor")).toBe("/acreedor");
    expect(currentNavHref(items, "/acreedor/drive")).toBeUndefined();
    expect(currentNavHref(items, "/acreedores")).toBeUndefined();
  });

  it("elige el inicio según el rol", (): void => {
    expect(homePathFor(["deudor", "admin"])).toBe("/admin/usuarios");
    expect(homePathFor(["deudor"])).toBe("/deudor");
    expect(homePathFor([])).toBe("/login");
  });
});

describe("vistas por rol", (): void => {
  it("ofrece una vista por rol, en orden fijo, con su primera sección", (): void => {
    expect(roleViewsFor(["deudor", "acreedor"])).toEqual([
      { role: "acreedor", label: "Me deben", href: "/acreedor" },
      { role: "deudor", label: "Debo", href: "/deudor" },
    ] satisfies RoleView[]);
    expect(roleViewsFor(["deudor", "acreedor", "admin"]).map((view: RoleView): string => view.label)).toEqual([
      "Admin",
      "Me deben",
      "Debo",
    ]);
    expect(roleViewsFor(["admin"])[0]?.href).toBe("/admin/usuarios");
  });

  it("con un solo rol o sin roles no hay selector", (): void => {
    expect(roleViewsFor(["deudor"])).toHaveLength(1);
    expect(roleViewsFor([])).toEqual([]);
  });

  it("la vista actual sale de la ruta, incluidas sus subrutas", (): void => {
    const roles: ("acreedor" | "deudor")[] = ["acreedor", "deudor"];
    expect(currentRole(roles, "/acreedor")).toBe("acreedor");
    expect(currentRole(roles, "/acreedor/cuentas/nueva")).toBe("acreedor");
    expect(currentRole(roles, "/acreedor/drive")).toBe("acreedor");
    expect(currentRole(roles, "/deudor")).toBe("deudor");
    expect(currentRole(roles, "/deudor/depositar")).toBe("deudor");
  });

  it("no confunde una ruta que solo empieza igual con una vista", (): void => {
    // "/acreedores" no es la vista de acreedor: cae en el primer rol de la persona.
    expect(currentRole(["acreedor", "deudor"], "/acreedores")).toBe("acreedor");
    expect(currentRole(["deudor", "acreedor"], "/deudores")).toBe("acreedor");
  });

  it("una ruta de un rol que la persona no tiene usa su primer rol", (): void => {
    expect(currentRole(["deudor"], "/acreedor/cuentas")).toBe("deudor");
    expect(currentRole(["acreedor", "deudor"], "/admin/usuarios")).toBe("acreedor");
  });

  it("sin roles no hay vista", (): void => {
    expect(currentRole([], "/acreedor")).toBeUndefined();
  });
});

describe("formatDateTime", (): void => {
  it("usa la hora de Guatemala", (): void => {
    expect(formatDateTime(new Date("2026-12-28T05:30:00Z"))).toContain("27/12/2026");
  });
});

describe("getAuthErrorMessage", (): void => {
  it("no muestra códigos desconocidos", (): void => {
    expect(getAuthErrorMessage({ code: "<script>" })).toBe(
      "No se pudo completar. Vuelve a intentarlo.",
    );
    expect(getAuthErrorMessage({ status: 429 })).toContain("Demasiados intentos");
  });
});
