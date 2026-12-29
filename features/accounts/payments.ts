import "server-only";
import type { ClientSession, Types } from "mongoose";
import { DepositModel } from "@/models/deposit";

/**
 * Total de depósitos aprobados por deudor. Nunca se guarda: se suma en cada consulta. Dentro de
 * una transacción hay que pasar `session` para leer el mismo estado que el resto del cambio.
 */
export async function approvedTotals(
  participantIds: readonly Types.ObjectId[],
  session?: ClientSession,
): Promise<Map<string, number>> {
  const totals: Map<string, number> = new Map(
    participantIds.map((id: Types.ObjectId): [string, number] => [id.toString(), 0]),
  );
  const sums: { _id: Types.ObjectId; total: number }[] = await DepositModel.aggregate<{
    _id: Types.ObjectId;
    total: number;
  }>([
    { $match: { participantId: { $in: participantIds }, status: "approved" } },
    { $group: { _id: "$participantId", total: { $sum: "$amount" } } },
  ]).session(session ?? null);
  for (const { _id, total } of sums) totals.set(_id.toString(), total);
  return totals;
}
