import type { MetadataRoute } from "next";
import { SHARE_FIELD, SHARE_PATH } from "@/features/pwa/constants";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Abona",
    short_name: "Abona",
    description: "Cuentas en común, préstamos y depósitos en un solo lugar.",
    lang: "es-GT",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7fbf9",
    theme_color: "#0b5d4b",
    categories: ["finance"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Solo Android: compartir la captura desde la aplicación del banco.
    share_target: {
      action: SHARE_PATH,
      method: "POST",
      enctype: "multipart/form-data",
      params: { files: [{ name: SHARE_FIELD, accept: ["image/*", "application/pdf"] }] },
    },
  };
}
