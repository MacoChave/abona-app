import { SHARE_CACHE, SHARE_KEY, SHARE_MAX_AGE_MS } from "@/features/pwa/constants";

const NAME_HEADER: string = "X-File-Name";
const TIME_HEADER: string = "X-Shared-At";

/**
 * El comprobante compartido pasa del service worker al formulario por Cache Storage. Es lo único
 * que se guarda en el teléfono, y se borra al leerlo.
 */
export async function saveSharedFile(file: File, now: number = Date.now()): Promise<void> {
  const cache: Cache = await caches.open(SHARE_CACHE);
  await cache.put(
    SHARE_KEY,
    new Response(file, {
      headers: {
        "Content-Type": file.type,
        [NAME_HEADER]: encodeURIComponent(file.name),
        [TIME_HEADER]: String(now),
      },
    }),
  );
}

export async function clearSharedFile(): Promise<void> {
  // Sin HTTPS el navegador no ofrece Cache Storage.
  if ("caches" in globalThis) await caches.delete(SHARE_CACHE);
}

/** Entrega el archivo una sola vez. null si no hay o si ya venció. */
export async function takeSharedFile(now: number = Date.now()): Promise<File | null> {
  if (!("caches" in globalThis)) return null;
  const cache: Cache = await caches.open(SHARE_CACHE);
  const response: Response | undefined = await cache.match(SHARE_KEY);
  const blob: Blob | undefined = await response?.blob();
  await clearSharedFile();
  if (!response || !blob) return null;
  if (now - Number(response.headers.get(TIME_HEADER)) > SHARE_MAX_AGE_MS) return null;
  return new File([blob], decodeURIComponent(response.headers.get(NAME_HEADER) ?? "comprobante"), {
    type: blob.type,
  });
}
