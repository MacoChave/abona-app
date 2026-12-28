import { failure, handleDepositRequest } from "@/features/deposits/http";
import { findSender, type DepositSender } from "@/features/deposits/service";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/session";

/** Depósito con sesión, del deudor o de su acreedor. */
export async function POST(request: Request): Promise<Response> {
  const user: CurrentUser | null = await getCurrentUser();
  if (!user) return failure(401, { message: "Tu sesión terminó. Vuelve a entrar." });
  return handleDepositRequest(
    request,
    user.id,
    (participantId: string): Promise<DepositSender> => findSender(user, participantId),
  );
}
