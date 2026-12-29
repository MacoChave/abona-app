import { defineConfig, devices, type PlaywrightTestConfig } from "@playwright/test";

const PORT: string = "3100";
const BASE_URL: string = `http://localhost:${PORT}`;
const mongoUrl: URL = new URL(
  process.env.TEST_MONGODB_URI ?? "mongodb://localhost:27018/?directConnection=true",
);
mongoUrl.pathname = `/abona_e2e_${Date.now()}`;

/** Prueba la aplicación compilada (`npm run test:e2e`) con un Google simulado. */
const config: PlaywrightTestConfig = defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  reporter: [["list", { printSteps: true }]],
  // El recorrido de depósitos es largo y un equipo lento pasa de un minuto. Cada acción tiene su
  // propio límite, así que una que se atasca falla en su paso y no al final.
  timeout: 180_000,
  use: {
    ...devices["Pixel 7"],
    baseURL: BASE_URL,
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    locale: "es-GT",
    timezoneId: "America/Guatemala",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "cp -r .next/static .next/standalone/.next/ && cp -r public .next/standalone/ && node .next/standalone/server.js",
    url: `${BASE_URL}/login`,
    timeout: 60_000,
    env: {
      PORT,
      HOSTNAME: "0.0.0.0",
      NODE_OPTIONS: "--import ./tests/e2e/fake-google-preload.ts",
      MONGODB_URI: mongoUrl.toString(),
      BETTER_AUTH_URL: BASE_URL,
      BETTER_AUTH_SECRET: "secreto-solo-para-pruebas-0123456789",
      GOOGLE_CLIENT_ID: "123456-pruebas.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "secreto-de-google-para-pruebas",
      NEXT_PUBLIC_GOOGLE_PICKER_API_KEY: "clave-de-picker-para-pruebas",
      TOKEN_ENCRYPTION_KEY: "clave-solo-para-pruebas-0123456789abc",
      CONTACT_EMAIL: "contacto@example.com",
      LINK_SIGNING_SECRET: "firma-solo-para-pruebas-0123456789abc",
    },
  },
});

export default config;
