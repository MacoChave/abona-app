/** Estado de instalación, compartido por toda la aplicación. */

interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** `prompt`: el navegador puede instalarla. `ios`: se instala a mano desde Safari. */
export type InstallMode = "none" | "prompt" | "ios";

let promptEvent: InstallPromptEvent | null = null;
const listeners: Set<() => void> = new Set<() => void>();

function setPrompt(event: InstallPromptEvent | null): void {
  promptEvent = event;
  for (const listener of listeners) listener();
}

/** El evento llega una sola vez, poco después de cargar. */
export function watchInstallPrompt(): () => void {
  const keep = (event: Event): void => setPrompt(event as InstallPromptEvent);
  const forget = (): void => setPrompt(null);
  window.addEventListener("beforeinstallprompt", keep);
  window.addEventListener("appinstalled", forget);
  return (): void => {
    window.removeEventListener("beforeinstallprompt", keep);
    window.removeEventListener("appinstalled", forget);
  };
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

function isIos(): boolean {
  // Un iPad se presenta como Mac, pero con pantalla táctil.
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1)
  );
}

export function getInstallMode(): InstallMode {
  if (window.matchMedia("(display-mode: standalone)").matches) return "none";
  if (promptEvent) return "prompt";
  return isIos() ? "ios" : "none";
}

export async function promptInstall(): Promise<void> {
  const event: InstallPromptEvent | null = promptEvent;
  // Cada evento sirve una vez; si la persona cancela, el navegador puede mandar otro.
  setPrompt(null);
  await event?.prompt();
}
