import { errorResponse, failure } from "@/features/deposits/http";
import { openReceipt, type ReceiptDownload } from "@/features/deposits/queries";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/session";

/** El comprobante pasa por aquí porque el deudor no tiene acceso a la carpeta de Drive. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/deposits/[id]/file">,
): Promise<Response> {
  const user: CurrentUser | null = await getCurrentUser();
  if (!user) return failure(401, { message: "Tu sesión terminó. Vuelve a entrar." });
  try {
    const { id }: { id: string } = await params;
    const { body, mimeType }: ReceiptDownload = await openReceipt(user, id);
    return new Response(body, {
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: unknown) {
    return errorResponse(error);
  }
}
