import { getAuth } from "@/lib/auth/server";
import type { Auth } from "@/lib/auth/options";

async function handle(request: Request): Promise<Response> {
  const auth: Auth = await getAuth();
  return auth.handler(request);
}

export { handle as GET, handle as POST };
