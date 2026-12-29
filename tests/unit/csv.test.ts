import { describe, expect, it } from "vitest";
import { portfolioCsv } from "@/features/reports/csv";
import type { PortfolioRow } from "@/features/reports/summary";

const ROW: PortfolioRow = {
  participantId: "p",
  accountId: "a",
  accountName: "Cena",
  type: "expense",
  accountStatus: "active",
  debtorName: "Ana",
  isActive: true,
  charged: 10_000,
  paid: 12_050,
  balance: -2_050,
  overdue: 0,
  loan: null,
};

function line(row: Partial<PortfolioRow>): string {
  return portfolioCsv([{ ...ROW, ...row }]).split("\r\n").slice(1).join("\r\n").trimEnd();
}

describe("portfolioCsv", (): void => {
  it("empieza con BOM y deja el saldo a favor como número negativo", (): void => {
    expect(portfolioCsv([]).startsWith("\uFEFFCuenta,Tipo")).toBe(true);
    expect(line({})).toBe("Cena,Gasto compartido,Activa,Ana,Sí,100.00,120.50,-20.50,0.00,,,");
  });

  it("protege comas, comillas y saltos de línea", (): void => {
    expect(line({ accountName: 'Cena, "fin"\nde año' })).toContain('"Cena, ""fin""\nde año",');
  });

  it("no deja que un nombre se ejecute como fórmula", (): void => {
    expect(line({ debtorName: "=1+1" })).toContain(",'=1+1,");
    expect(line({ accountName: " @SUMA(A1)" })).toMatch(/^' @SUMA/);
  });
});
