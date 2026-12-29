/** Ventana de Google Picker. Su script se carga solo cuando el acreedor autoriza una carpeta. */

interface PickerSession {
  accessToken: string;
  apiKey: string;
  appId: string;
}

interface PickerResponse {
  action: string;
  docs?: { id: string }[];
}

interface PickerView {
  setIncludeFolders(value: boolean): PickerView;
  setSelectFolderEnabled(value: boolean): PickerView;
  setFileIds(value: string): PickerView;
}

interface PickerBuilder {
  setAppId(value: string): PickerBuilder;
  setOAuthToken(value: string): PickerBuilder;
  setDeveloperKey(value: string): PickerBuilder;
  setLocale(value: string): PickerBuilder;
  setTitle(value: string): PickerBuilder;
  addView(view: PickerView): PickerBuilder;
  setCallback(callback: (response: PickerResponse) => void): PickerBuilder;
  build(): { setVisible(value: boolean): void };
}

interface GoogleWindow extends Window {
  gapi?: {
    load(name: string, options: { callback: () => void; onerror: () => void }): void;
  };
  google?: {
    picker: {
      DocsView: new (viewId: string) => PickerView;
      PickerBuilder: new () => PickerBuilder;
      ViewId: { DOCS: string };
      Action: { PICKED: string; CANCEL: string };
    };
  };
}

const SCRIPT_URL: string = "https://apis.google.com/js/api.js";

function loadScript(): Promise<void> {
  if ((window as GoogleWindow).gapi) return Promise.resolve();
  return new Promise<void>((resolve: () => void, reject: (error: Error) => void): void => {
    const script: HTMLScriptElement = document.createElement("script");
    script.src = SCRIPT_URL;
    script.onload = (): void => resolve();
    script.onerror = (): void => {
      script.remove();
      reject(new Error("No se pudo cargar Google Picker"));
    };
    document.head.append(script);
  });
}

function loadPicker(): Promise<void> {
  return new Promise<void>((resolve: () => void, reject: (error: Error) => void): void => {
    (window as GoogleWindow).gapi?.load("picker", {
      callback: resolve,
      onerror: (): void => reject(new Error("No se pudo cargar Google Picker")),
    });
  });
}

/**
 * Abre la ventana solo con esa carpeta. Al elegirla, Google da a la aplicación acceso a ella.
 * false si la persona cerró la ventana.
 */
export async function authorizeFolder(
  { accessToken, apiKey, appId }: PickerSession,
  folderId: string,
): Promise<boolean> {
  await loadScript();
  await loadPicker();
  const picker: NonNullable<GoogleWindow["google"]>["picker"] | undefined = (window as GoogleWindow).google
    ?.picker;
  if (!picker) throw new Error("Google Picker no está disponible");
  return new Promise<boolean>((resolve: (isAuthorized: boolean) => void): void => {
    const view: PickerView = new picker.DocsView(picker.ViewId.DOCS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(true)
      .setFileIds(folderId);
    new picker.PickerBuilder()
      .setAppId(appId)
      .setOAuthToken(accessToken)
      .setDeveloperKey(apiKey)
      .setLocale("es")
      .setTitle("Elige la carpeta para darle acceso a Abona")
      .addView(view)
      .setCallback(({ action, docs }: PickerResponse): void => {
        if (action === picker.Action.PICKED) resolve(docs?.[0]?.id === folderId);
        if (action === picker.Action.CANCEL) resolve(false);
      })
      .build()
      .setVisible(true);
  });
}
