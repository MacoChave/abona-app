import { failure } from "@/features/deposits/http";
import { portfolioCsv } from "@/features/reports/csv";
import { listPortfolio } from "@/features/reports/summary";
import { getUserWithRole, type CurrentUser } from "@/lib/auth/session";
import { toIsoDate } from "@/lib/dates";

/** Saldos del acreedor, con una fila por deudor y cuenta. */
export async function GET(): Promise<Response> {
  const creditor: CurrentUser | null = await getUserWithRole("acreedor");
  if (!creditor) return failure(401, { message: "Tu sesión terminó. Vuelve a entrar." });
  return new Response(portfolioCsv(await listPortfolio(creditor.id)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="abona-${toIsoDate(new Date())}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
