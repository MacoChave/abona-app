import * as Sentry from "@sentry/nextjs";
import { scrubEvent } from "@/lib/error-report";

/** Sin SENTRY_DSN no se envía nada y los errores quedan solo en el registro del servidor. */
export function register(): void {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.SENTRY_DSN) return;
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.VERCEL_ENV ?? "local",
    release: process.env.VERCEL_GIT_COMMIT_SHA,
    // Los errores que la aplicación atiende se registran con console.error.
    integrations: [Sentry.captureConsoleIntegration({ levels: ["error"] })],
    beforeSend: scrubEvent,
    beforeBreadcrumb: (): null => null,
  });
}

export const onRequestError: typeof Sentry.captureRequestError = Sentry.captureRequestError;
