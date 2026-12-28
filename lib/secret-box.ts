import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, type CipherGCM, type DecipherGCM } from "node:crypto";

const ALGORITHM = "aes-256-gcm" as const;
const VERSION: string = "v1";

/** Acepta una clave de cualquier formato con longitud suficiente. */
function toKey(secret: string): Buffer {
  return createHash("sha256").update(`abona:token:${secret}`).digest();
}

/** `context` ata el texto cifrado a su dueño: copiado a otro usuario no se puede abrir. */
export function encryptSecret(text: string, secret: string, context: string): string {
  const iv: Buffer = randomBytes(12);
  const cipher: CipherGCM = createCipheriv(ALGORITHM, toKey(secret), iv);
  cipher.setAAD(Buffer.from(context));
  const encrypted: Buffer = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [
    VERSION,
    ...[iv, cipher.getAuthTag(), encrypted].map((part: Buffer): string => part.toString("base64url")),
  ].join(".");
}

/** null si se cifró con otra clave, para otro contexto, o si se alteró. */
export function decryptSecret(sealed: string, secret: string, context: string): string | null {
  const [version, iv, tag, encrypted]: string[] = sealed.split(".");
  if (version !== VERSION || !iv || !tag || !encrypted) return null;
  try {
    const decipher: DecipherGCM = createDecipheriv(ALGORITHM, toKey(secret), Buffer.from(iv, "base64url"), {
      authTagLength: 16,
    });
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(encrypted, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
