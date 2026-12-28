import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root: string = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": root.replace(/\/$/, ""),
      // Ese paquete lanza un error fuera del empaquetado de Next.js.
      "server-only": `${root}tests/helpers/empty.ts`,
    },
  },
  test: {
    environment: "node",
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          setupFiles: ["tests/helpers/database.ts"],
          hookTimeout: 30_000,
          testTimeout: 15_000,
        },
      },
    ],
  },
});
