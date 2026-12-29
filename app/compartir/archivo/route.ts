import { SHARED_DEPOSIT_PATH } from "@/features/pwa/constants";

/**
 * Lo normal es que el service worker atienda esta dirección. Si aún no está activo, el archivo se
 * descarta y el formulario pide adjuntarlo.
 */
export function POST(): Response {
  return new Response(null, { status: 303, headers: { Location: SHARED_DEPOSIT_PATH } });
}
