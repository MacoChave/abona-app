"use client";

import { useEffect } from "react";
import { watchInstallPrompt } from "@/features/pwa/install";

/** Registra el service worker y espera el aviso de instalación del navegador. */
export function PwaSetup(): null {
  useEffect((): (() => void) => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/serwist/sw.js", { scope: "/", updateViaCache: "none" })
        .catch((error: unknown): void => console.error("No se registró el service worker", error));
    }
    return watchInstallPrompt();
  }, []);
  return null;
}
