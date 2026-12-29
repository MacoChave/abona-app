/** Lo que cambia antes de salir hacia Sentry. */
interface ReportedEvent {
  request?: { url?: string; method?: string };
  user?: unknown;
  extra?: unknown;
}

/** Los tokens de estas rutas dan acceso sin contraseña. */
const TOKEN_PATHS: RegExp = /\/(r|acceso)\/[\w.~%-]+/g;
const EMAILS: RegExp = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;

/**
 * Quita del error lo que identifica a una persona o da acceso: cookies, cabeceras, formularios,
 * tokens de enlaces y correos.
 */
export function scrubEvent<Event extends ReportedEvent>(event: Event): Event {
  const { request }: ReportedEvent = event;
  const kept: ReportedEvent = {
    ...event,
    user: undefined,
    extra: undefined,
    request: request && { method: request.method, url: request.url?.split("?")[0] },
  };
  return JSON.parse(
    JSON.stringify(kept).replace(TOKEN_PATHS, "/$1/[token]").replace(EMAILS, "[correo]"),
  ) as Event;
}
