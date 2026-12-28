import { createHash, timingSafeEqual } from "node:crypto";
import { generateMonthlyCharges, type MonthlyRunResult } from "@/features/accounts/charges";
import { getEnv } from "@/lib/env";

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Vercel Cron manda `Authorization: Bearer CRON_SECRET`. */
function isAuthorized(request: Request): boolean {
  const secret: string | undefined = getEnv().CRON_SECRET;
  if (!secret) return false;
  return timingSafeEqual(
    digest(request.headers.get("authorization") ?? ""),
    digest(`Bearer ${secret}`),
  );
}

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const result: MonthlyRunResult = await generateMonthlyCharges();
  return Response.json(result, { status: result.failed > 0 ? 500 : 200 });
}
