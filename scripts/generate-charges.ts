import mongoose from "mongoose";
import { generateMonthlyCharges, type MonthlyRunResult } from "@/features/accounts/charges";

/** Lo mismo que hace el cron en Vercel, para correrlo a mano en local. */
generateMonthlyCharges()
  .then(({ accounts, charges, failed }: MonthlyRunResult): void => {
    console.log(`Cargos creados: ${charges} en ${accounts} cuentas. Con error: ${failed}.`);
    if (failed > 0) process.exitCode = 1;
  })
  .catch((error: unknown): void => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally((): Promise<void> => mongoose.disconnect());
