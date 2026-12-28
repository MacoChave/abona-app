import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/** Une la respuesta de Google con el navegador y el usuario que la pidieron. */
export const DRIVE_STATE_COOKIE: string = "abona_drive_state";
export const DRIVE_STATE_PATH: string = "/api/drive";
export const DRIVE_STATE_SECONDS: number = 10 * 60;

export function stateCookieValue(state: string, userId: string): string {
  return createHash("sha256").update(`${state}:${userId}`).digest("base64url");
}

export function isValidState(cookie: string | undefined, state: string | null, userId: string): boolean {
  if (!cookie || !state) return false;
  const expected: Buffer = Buffer.from(stateCookieValue(state, userId));
  const received: Buffer = Buffer.from(cookie);
  return expected.length === received.length && timingSafeEqual(expected, received);
}
