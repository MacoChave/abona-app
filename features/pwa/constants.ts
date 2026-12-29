/** Aviso que el service worker muestra cuando no hay conexión. */
export const OFFLINE_PATH = "/sin-conexion";

/** Recibe lo que otra aplicación comparte (share_target del manifest). */
export const SHARE_PATH = "/compartir/archivo";
export const SHARE_FIELD = "file";

/** A dónde llega la persona después de compartir. */
export const SHARED_DEPOSIT_PATH = "/deudor/depositar?compartido=1";

export const SHARE_CACHE = "abona-compartido";
export const SHARE_KEY = "/archivo-compartido";
/** Pasado este tiempo, lo compartido ya no se usa. */
export const SHARE_MAX_AGE_MS = 10 * 60 * 1000;
