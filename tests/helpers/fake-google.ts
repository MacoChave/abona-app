/**
 * Google simulado: responde a `fetch` como OAuth y Drive, con los archivos en memoria. Lo usan
 * las pruebas de integración y, precargado en el servidor, las de Playwright.
 */
export interface FakeFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  trashed: boolean;
  /** La carpeta es de la persona conectada. */
  ownedByMe: boolean;
  /** La persona le dio acceso a la aplicación. Sin él, Drive responde como si no existiera. */
  granted: boolean;
  bytes: Uint8Array;
}

export interface FakeGoogle {
  files: Map<string, FakeFile>;
  /** Con true, Google rechaza el refresh token, como cuando la persona quita el permiso. */
  revoked: boolean;
  /** Con true, falla la subida de archivos. */
  uploadFails: boolean;
  /** Con true, un archivo sin acceso lo obtiene después de la primera consulta, como tras Picker. */
  grantsAfterMiss: boolean;
  /** Permisos que la persona aceptó. */
  scope: string;
  /** Carpeta que la persona creó en su Drive. */
  addFolder: (folder?: Partial<FakeFile>) => FakeFile;
  restore: () => void;
}

const FOLDER_MIME_TYPE: string = "application/vnd.google-apps.folder";
export const FULL_SCOPE: string = "https://www.googleapis.com/auth/drive.file";

function readMultipart(body: Uint8Array, contentType: string): { metadata: object; bytes: Uint8Array; mimeType: string } {
  const boundary: string = contentType.split("boundary=")[1] ?? "";
  // latin1 conserva un carácter por byte, así las posiciones del texto sirven para el archivo.
  const text: string = Buffer.from(body).toString("latin1");
  const parts: string[] = text.split(`--${boundary}`);
  const json: string = Buffer.from((parts[1] ?? "").split("\r\n\r\n")[1] ?? "{}", "latin1").toString("utf8");
  const [headers = "", ...rest]: string[] = (parts[2] ?? "").split("\r\n\r\n");
  const content: string = rest.join("\r\n\r\n").replace(/\r\n$/, "");
  return {
    metadata: JSON.parse(json) as object,
    bytes: new Uint8Array(Buffer.from(content, "latin1")),
    mimeType: /Content-Type: (.+)/.exec(headers)?.[1]?.trim() ?? "",
  };
}

export function installFakeGoogle(): FakeGoogle {
  const original: typeof fetch = globalThis.fetch;
  let nextId: number = 1;
  const google: FakeGoogle = {
    files: new Map(),
    revoked: false,
    uploadFails: false,
    grantsAfterMiss: false,
    scope: FULL_SCOPE,
    addFolder: (folder: Partial<FakeFile> = {}): FakeFile => add({ mimeType: FOLDER_MIME_TYPE, ...folder }),
    restore: (): void => {
      globalThis.fetch = original;
    },
  };

  function add(file: Partial<FakeFile>): FakeFile {
    const id: string = `archivo-simulado-${nextId++}`;
    const created: FakeFile = {
      id,
      name: "",
      mimeType: "",
      parents: [],
      trashed: false,
      ownedByMe: true,
      granted: true,
      bytes: new Uint8Array(),
      ...file,
    };
    google.files.set(created.id, created);
    return created;
  }

  async function answer(request: Request, url: URL): Promise<Response> {
    if (url.pathname === "/token") {
      const fields: URLSearchParams = new URLSearchParams(await request.text());
      if (google.revoked || fields.get("code") === "invalido") {
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      }
      return Response.json({
        access_token: "acceso-simulado",
        scope: google.scope,
        ...(fields.get("grant_type") === "authorization_code" ? { refresh_token: "refresco-simulado" } : {}),
      });
    }
    if (url.pathname === "/revoke") return new Response(null, { status: 200 });
    if (request.headers.get("authorization") !== "Bearer acceso-simulado") {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    if (url.pathname === "/drive/v3/about") {
      return Response.json({ user: { emailAddress: "acreedor@example.com" } });
    }
    if (url.pathname === "/upload/drive/v3/files") {
      if (google.uploadFails) return Response.json({ error: "backendError" }, { status: 503 });
      const { metadata, bytes, mimeType }: ReturnType<typeof readMultipart> = readMultipart(
        new Uint8Array(await request.arrayBuffer()),
        request.headers.get("content-type") ?? "",
      );
      return Response.json({ id: add({ ...metadata, bytes, mimeType }).id });
    }
    const file: FakeFile | undefined = google.files.get(url.pathname.split("/").at(-1) ?? "");
    if (!file?.granted) {
      if (file && google.grantsAfterMiss) file.granted = true;
      return Response.json({ error: "notFound" }, { status: 404 });
    }
    if (request.method === "DELETE") {
      google.files.delete(file.id);
      return new Response(null, { status: 204 });
    }
    if (url.searchParams.get("alt") === "media") return new Response(new Uint8Array(file.bytes));
    return Response.json({
      id: file.id,
      mimeType: file.mimeType,
      trashed: file.trashed,
      ownedByMe: file.ownedByMe,
      capabilities: { canAddChildren: true },
      webViewLink: `https://drive.google.com/drive/folders/${file.id}`,
    });
  }

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url: URL = new URL(input instanceof Request ? input.url : input);
    if (!url.hostname.endsWith("googleapis.com")) return original(input, init);
    return answer(new Request(input, init), url);
  };
  return google;
}

export function receiptsOf(google: FakeGoogle): FakeFile[] {
  return [...google.files.values()].filter(({ mimeType }: FakeFile): boolean => mimeType !== FOLDER_MIME_TYPE);
}
