/// <reference lib="webworker" />
import { NetworkOnly, Serwist, type PrecacheEntry, type SerwistGlobalConfig } from "serwist";
import { OFFLINE_PATH, SHARE_FIELD, SHARE_PATH, SHARED_DEPOSIT_PATH } from "@/features/pwa/constants";
import { clearSharedFile, saveSharedFile } from "@/features/pwa/shared-file";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/** Guarda el archivo y abre el formulario. Sin archivo, el formulario lo pide. */
async function receiveShare(request: Request): Promise<Response> {
  try {
    const entry: FormDataEntryValue | null = (await request.formData()).get(SHARE_FIELD);
    if (entry instanceof File && entry.size > 0) await saveSharedFile(entry);
    else await clearSharedFile();
  } catch (error: unknown) {
    console.error("No se pudo recibir el archivo compartido", error);
  }
  return Response.redirect(SHARED_DEPOSIT_PATH, 303);
}

self.addEventListener("fetch", (event: FetchEvent): void => {
  const { pathname, origin }: URL = new URL(event.request.url);
  if (event.request.method === "POST" && origin === self.location.origin && pathname === SHARE_PATH) {
    event.respondWith(receiveShare(event.request));
  }
});

// Guarda solo el aviso sin conexión, con sus estilos y su letra. Las páginas, los saldos y los
// comprobantes van siempre a la red.
const serwist: Serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      matcher: ({ request }: { request: Request }): boolean => request.mode === "navigate",
      handler: new NetworkOnly(),
    },
  ],
  fallbacks: {
    entries: [
      {
        url: OFFLINE_PATH,
        matcher: ({ request }: { request: Request }): boolean => request.mode === "navigate",
      },
    ],
  },
});

serwist.addEventListeners();
