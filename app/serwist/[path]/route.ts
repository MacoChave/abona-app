import { randomUUID } from "node:crypto";
import { createSerwistRoute } from "@serwist/turbopack";
import { OFFLINE_PATH } from "@/features/pwa/constants";

/** Compila el service worker durante `next build` y lo sirve en /serwist/sw.js. */
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET }: ReturnType<
  typeof createSerwistRoute
> = createSerwistRoute({
  swSrc: "features/pwa/service-worker.ts",
  globPatterns: [".next/static/**/*.css", ".next/static/media/geist-latin-wght-normal*.woff2"],
  additionalPrecacheEntries: [{ url: OFFLINE_PATH, revision: randomUUID() }],
  useNativeEsbuild: false,
  esbuildOptions: { format: "iife", sourcemap: false },
});
