import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";

/**
 * Orígenes extra para las Server Actions, separados por coma. Un túnel cambia el host pero no el
 * origen, y Next.js lo rechaza. Solo lo define compose.yaml; en producción queda vacío.
 */
const allowedOrigins: string[] = (process.env.SERVER_ACTIONS_ALLOWED_ORIGINS ?? "")
  .split(",")
  .filter(Boolean);

const nextConfig: NextConfig = {
  experimental: { serverActions: { allowedOrigins } },
  output: "standalone",
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          // Fuera de Abona solo sale el dominio. Google lo necesita para aceptar la clave de Picker.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // La URL contiene un token: no debe salir, indexarse ni guardarse en cachés.
      ...["/acceso/:path*", "/r/:path*", "/api/r/:path*"].map((source: string) => ({
        source,
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      })),
    ];
  },
};

export default withSerwist(nextConfig);
