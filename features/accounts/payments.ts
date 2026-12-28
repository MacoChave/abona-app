import "server-only";
import type { Types } from "mongoose";

/**
 * Total de depósitos aprobados por deudor. Los saldos, el estado de las cuotas y el cambio de
 * plan ya lo descuentan. La fase 3 lo lee de `deposits`; hasta entonces nadie ha abonado.
 */
export async function approvedTotals(
  participantIds: readonly Types.ObjectId[],
): Promise<Map<string, number>> {
  return new Map(participantIds.map((id: Types.ObjectId): [string, number] => [id.toString(), 0]));
}
