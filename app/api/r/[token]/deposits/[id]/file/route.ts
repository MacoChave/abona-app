import { invalidLink, receiptResponse } from "@/features/deposits/http";
import { openLinkReceipt, type ReceiptDownload } from "@/features/deposits/queries";
import { findLinkParticipant } from "@/lib/link-token";
import type { ParticipantRecord } from "@/models/participant";

/** Comprobante desde el enlace de un deudor. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/r/[token]/deposits/[id]/file">,
): Promise<Response> {
  const { token, id }: { token: string; id: string } = await params;
  const participant: ParticipantRecord | null = await findLinkParticipant(token);
  if (!participant) return invalidLink();
  return receiptResponse((): Promise<ReceiptDownload> => openLinkReceipt(participant._id, id));
}
