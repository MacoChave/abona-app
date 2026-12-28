import { describe, expect, it } from "vitest";
import { getAuthErrorMessage } from "@/lib/auth/errors";
import { homePathFor, navItemsFor, type NavItem } from "@/lib/auth/permissions";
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
    expect(hrefs).toEqual(["/acreedor", "/deudor"]);
  });

  it("elige el inicio según el rol", (): void => {
    expect(homePathFor(["deudor", "admin"])).toBe("/admin/usuarios");
    expect(homePathFor(["deudor"])).toBe("/deudor");
    expect(homePathFor([])).toBe("/login");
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
      "No se pudo iniciar sesión. Vuelve a intentarlo.",
    );
    expect(getAuthErrorMessage({ status: 429 })).toContain("Demasiados intentos");
  });
});
