import { handleDepositRequest, invalidLink } from "@/features/deposits/http";
import type { DepositSender } from "@/features/deposits/service";
import { findLinkParticipant } from "@/lib/link-token";
import type { ParticipantRecord } from "@/models/participant";

/** Depósito desde el enlace de un deudor. El enlace ya dice en qué cuenta. */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/r/[token]/deposits">,
): Promise<Response> {
  const { token }: { token: string } = await params;
  const participant: ParticipantRecord | null = await findLinkParticipant(token);
  if (!participant) return invalidLink();
  return handleDepositRequest(
    request,
    `link:${participant._id.toString()}`,
    async (): Promise<DepositSender> => ({ participant, submittedBy: "link", actorId: null }),
  );
}
