import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { connectDrive } from "@/features/drive/service";
import { getUserWithRole, type CurrentUser } from "@/lib/auth/session";
import { DRIVE_STATE_COOKIE, DRIVE_STATE_PATH, isValidState } from "@/lib/drive/state";
import { getEnv } from "@/lib/env";

type Outcome = "conectado" | "cancelado" | "sin-permiso" | "error";

async function finish(request: Request, user: CurrentUser): Promise<Outcome> {
  const params: URLSearchParams = new URL(request.url).searchParams;
  const cookieStore: Awaited<ReturnType<typeof cookies>> = await cookies();
  const stored: string | undefined = cookieStore.get(DRIVE_STATE_COOKIE)?.value;
  cookieStore.delete({ name: DRIVE_STATE_COOKIE, path: DRIVE_STATE_PATH });
  if (!isValidState(stored, params.get("state"), user.id)) return "error";
  if (params.get("error")) return "cancelado";
  const code: string | null = params.get("code");
  if (!code) return "error";
  try {
    return (await connectDrive(user.id, code)) ? "conectado" : "sin-permiso";
  } catch (error: unknown) {
    console.error("No se pudo conectar Google Drive", error);
    return "error";
  }
}

/** Google regresa aquí con el permiso, o con el motivo por el que no se dio. */
export async function GET(request: Request): Promise<Response> {
  const baseUrl: string = getEnv().BETTER_AUTH_URL;
  const user: CurrentUser | null = await getUserWithRole("acreedor");
  if (!user) return Response.redirect(new URL("/login", baseUrl));
  const outcome: Outcome = await finish(request, user);
  revalidatePath("/", "layout");
  return new Response(null, {
    status: 302,
    headers: { Location: new URL(`/acreedor/drive?resultado=${outcome}`, baseUrl).toString() },
  });
}
