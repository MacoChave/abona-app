import "server-only";
import { randomBytes } from "node:crypto";
import { DriveError } from "@/lib/drive/errors";
import { getEnv, type Env } from "@/lib/env";

/** Llamadas a Google por HTTP. No conoce usuarios ni cuentas. */

/** La aplicación solo ve lo que ella crea o lo que la persona elige con Google Picker. */
export const DRIVE_SCOPE: string = "https://www.googleapis.com/auth/drive.file";
const FOLDER_MIME_TYPE: string = "application/vnd.google-apps.folder";
const FILES_URL: string = "https://www.googleapis.com/drive/v3/files";
const TIMEOUT_MS: number = 20_000;

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  encryptionKey: string;
  redirectUri: string;
}

/** null si faltan las credenciales. */
export function getGoogleConfig(): GoogleConfig | null {
  const env: Env = getEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.TOKEN_ENCRYPTION_KEY) return null;
  return {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    encryptionKey: env.TOKEN_ENCRYPTION_KEY,
    redirectUri: new URL("/api/drive/callback", env.BETTER_AUTH_URL).toString(),
  };
}

export function requireGoogleConfig(): GoogleConfig {
  const config: GoogleConfig | null = getGoogleConfig();
  if (!config) throw new DriveError("NOT_CONFIGURED");
  return config;
}

export function authorizationUrl({ clientId, redirectUri }: GoogleConfig, state: string): string {
  const url: URL = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: DRIVE_SCOPE,
    // Las dos hacen que Google entregue un refresh token en cada conexión.
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  return url.toString();
}

/** Un fallo de red cuenta como Drive no disponible. */
async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error: unknown) {
    console.error("No hubo respuesta de Google", error);
    throw new DriveError("UNAVAILABLE");
  }
}

/** Google explica el motivo en el cuerpo; se registra sin datos de la persona. */
async function unavailable(action: string, response: Response): Promise<DriveError> {
  const reason: string = (await response.text().catch((): string => "")).slice(0, 500);
  console.error(`Google respondió ${response.status} al ${action}`, reason);
  return new DriveError("UNAVAILABLE");
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  scope?: string;
  error?: string;
}

async function requestToken(fields: Record<string, string>): Promise<TokenResponse> {
  const { clientId, clientSecret }: GoogleConfig = requireGoogleConfig();
  const response: Response = await request("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ ...fields, client_id: clientId, client_secret: clientSecret }),
  });
  const body: TokenResponse = (await response.json().catch((): object => ({}))) as TokenResponse;
  if (!response.ok && body.error !== "invalid_grant") {
    console.error(`Google respondió ${response.status} al pedir un token`, body.error);
    throw new DriveError("UNAVAILABLE");
  }
  return body;
}

export interface GrantedTokens {
  accessToken: string;
  refreshToken: string;
}

/** null si el código no sirve o la persona no marcó el permiso de Drive. */
export async function exchangeCode(code: string): Promise<GrantedTokens | null> {
  const body: TokenResponse = await requestToken({
    grant_type: "authorization_code",
    code,
    redirect_uri: requireGoogleConfig().redirectUri,
  });
  const hasScope: boolean = (body.scope ?? "").split(" ").includes(DRIVE_SCOPE);
  if (!body.access_token || !body.refresh_token || !hasScope) return null;
  return { accessToken: body.access_token, refreshToken: body.refresh_token };
}

/** null si la persona revocó el acceso o el token venció. */
export async function refreshAccessToken(refreshToken: string): Promise<string | null> {
  const body: TokenResponse = await requestToken({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  if (body.error === "invalid_grant") return null;
  if (!body.access_token) throw new DriveError("UNAVAILABLE");
  return body.access_token;
}

/** Al desconectar. Si Google no responde, igual se borra el token de la base. */
export async function revokeToken(token: string): Promise<void> {
  await request("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    body: new URLSearchParams({ token }),
  }).catch((): void => undefined);
}

function authorized(accessToken: string): { Authorization: string } {
  return { Authorization: `Bearer ${accessToken}` };
}

export async function getDriveEmail(accessToken: string): Promise<string> {
  const response: Response = await request(
    "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)",
    { headers: authorized(accessToken) },
  );
  if (!response.ok) throw await unavailable("leer la cuenta de Drive", response);
  const { user }: { user?: { emailAddress?: string } } = (await response.json()) as {
    user?: { emailAddress?: string };
  };
  return user?.emailAddress ?? "Google Drive";
}

export interface DriveFolder {
  id: string;
  url: string;
}

interface FileResponse {
  id: string;
  mimeType?: string;
  trashed?: boolean;
  webViewLink?: string;
  capabilities?: { canAddChildren?: boolean };
}

function toFolder({ id, webViewLink }: FileResponse): DriveFolder {
  return { id, url: webViewLink ?? `https://drive.google.com/drive/folders/${id}` };
}

export async function createFolder(accessToken: string, name: string): Promise<DriveFolder> {
  const response: Response = await request(`${FILES_URL}?fields=id,webViewLink`, {
    method: "POST",
    headers: { ...authorized(accessToken), "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME_TYPE }),
  });
  if (!response.ok) throw await unavailable("crear la carpeta", response);
  return toFolder((await response.json()) as FileResponse);
}

/** null si no existe, está en la papelera, no es carpeta o no se puede guardar en ella. */
export async function findFolder(accessToken: string, id: string): Promise<DriveFolder | null> {
  const response: Response = await request(
    `${FILES_URL}/${encodeURIComponent(id)}?supportsAllDrives=true&fields=id,mimeType,trashed,webViewLink,capabilities(canAddChildren)`,
    { headers: authorized(accessToken) },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw await unavailable("buscar la carpeta", response);
  const file: FileResponse = (await response.json()) as FileResponse;
  const isUsable: boolean =
    file.mimeType === FOLDER_MIME_TYPE && !file.trashed && file.capabilities?.canAddChildren !== false;
  return isUsable ? toFolder(file) : null;
}

export interface UploadInput {
  folderId: string;
  name: string;
  mimeType: string;
  bytes: Uint8Array<ArrayBuffer>;
}

/** Devuelve el id del archivo en Drive. */
export async function uploadFile(
  accessToken: string,
  { folderId, name, mimeType, bytes }: UploadInput,
): Promise<string> {
  const boundary: string = `abona-${randomBytes(16).toString("hex")}`;
  const metadata: string = JSON.stringify({ name, parents: [folderId] });
  const body: Blob = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
    `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    bytes,
    `\r\n--${boundary}--`,
  ]);
  const response: Response = await request(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id",
    {
      method: "POST",
      headers: {
        ...authorized(accessToken),
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  if (!response.ok) throw await unavailable("subir el comprobante", response);
  return ((await response.json()) as FileResponse).id;
}

export async function downloadFile(accessToken: string, id: string): Promise<Response> {
  const response: Response = await request(
    `${FILES_URL}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`,
    { headers: authorized(accessToken) },
  );
  if (response.status === 404) throw new DriveError("FILE_MISSING");
  if (!response.ok) throw await unavailable("leer el comprobante", response);
  return response;
}

export async function deleteFile(accessToken: string, id: string): Promise<void> {
  const response: Response = await request(
    `${FILES_URL}/${encodeURIComponent(id)}?supportsAllDrives=true`,
    { method: "DELETE", headers: authorized(accessToken) },
  );
  if (!response.ok && response.status !== 404) throw await unavailable("borrar el archivo", response);
}
