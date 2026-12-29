import { ACCOUNT_TYPE_LABELS } from "@/features/accounts/constants";
import type { InstallmentView } from "@/features/accounts/queries";
import type { PortfolioRow } from "@/features/reports/summary";

const HEADERS: readonly string[] = [
  "Cuenta",
  "Tipo",
  "Estado",
  "Deudor",
  "Participa",
  "Cargos (GTQ)",
  "Abonado (GTQ)",
  "Saldo (GTQ)",
  "Vencido (GTQ)",
  "Cuotas pagadas",
  "Cuotas totales",
  "Próximo vencimiento",
];

/** Un nombre que empieza como fórmula se ejecutaría al abrir el archivo en Excel. */
function textCell(value: string): string {
  const safe: string = /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

function moneyCell(cents: number): string {
  return (cents / 100).toFixed(2);
}

function toCells(row: PortfolioRow): string[] {
  const installments: InstallmentView[] = row.loan?.installments ?? [];
  const unpaid: InstallmentView[] = installments.filter(({ status }: InstallmentView): boolean => status !== "paid");
  return [
    textCell(row.accountName),
    ACCOUNT_TYPE_LABELS[row.type],
    row.accountStatus === "active" ? "Activa" : "Archivada",
    textCell(row.debtorName),
    row.isActive ? "Sí" : "No",
    moneyCell(row.charged),
    moneyCell(row.paid),
    moneyCell(row.balance),
    moneyCell(row.overdue),
    row.loan ? String(installments.length - unpaid.length) : "",
    row.loan ? String(installments.length) : "",
    unpaid[0]?.dueDate ?? "",
  ];
}

/** Con BOM y CRLF, para que Excel lea bien las tildes. */
export function portfolioCsv(rows: readonly PortfolioRow[]): string {
  return `\uFEFF${[HEADERS, ...rows.map(toCells)].map((cells: readonly string[]): string => `${cells.join(",")}\r\n`).join("")}`;
}
