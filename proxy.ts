import { NextResponse, type NextRequest } from "next/server";
import { buildCsp } from "@/lib/csp";

/** Next.js lee el nonce de esta cabecera y lo pone en sus scripts. */
export function proxy(request: NextRequest): NextResponse {
  const csp: string = buildCsp(
    Buffer.from(crypto.randomUUID()).toString("base64"),
    process.env.NODE_ENV === "development",
  );
  const headers: Headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", csp);
  const response: NextResponse = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config: { matcher: { source: string; missing: { type: "header"; key: string; value?: string }[] }[] } = {
  matcher: [
    {
      // Solo páginas. /sin-conexion se guarda en el teléfono, así que no puede llevar un nonce. El
      // worker de /ocr/ tampoco: con la CSP de las páginas no puede usar WebAssembly.
      source: "/((?!api/|_next/|serwist/|icons/|ocr/|compartir/|sin-conexion|manifest.webmanifest|icon.svg).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
