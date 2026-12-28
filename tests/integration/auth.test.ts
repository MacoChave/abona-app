import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createUser,
  findUserStatus,
  prepareAccessReset,
  setUserStatus,
  type UserListItem,
} from "@/features/users/service";
import { createAccessLink, findAccessLinkOwner } from "@/lib/auth/access-link";
import { createAuth, type Auth } from "@/lib/auth/options";
import { getAuth } from "@/lib/auth/server";
import { getEnv } from "@/lib/env";

const ORIGIN: string = "http://localhost:3000";
const PASSWORD: string = "clave-de-prueba-1";
const ACTOR_ID: string = "f".repeat(24);

let auth: Auth;
let ana: UserListItem;

beforeEach(async (): Promise<void> => {
  auth = await getAuth();
  ana = await createUser(null, { name: "Ana López", email: "ana@abona.gt", roles: ["deudor"] });
});

function post(path: string, body: object, headers: Record<string, string> = {}): Promise<Response> {
  return auth.handler(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: ORIGIN,
        "x-forwarded-for": "203.0.113.7",
        ...headers,
      },
      body: JSON.stringify(body),
    }),
  );
}

function cookiesOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie: string): string => cookie.split(";")[0]!)
    .join("; ");
}

async function newToken(user: UserListItem): Promise<string> {
  const { url }: { url: string } = await createAccessLink(user.id, user.status);
  return url.split("/").at(-1)!;
}

async function acceptInvitation(): Promise<void> {
  const response: Response = await post("/reset-password", {
    token: await newToken(ana),
    newPassword: PASSWORD,
  });
  expect(response.status).toBe(200);
}

function signIn(password: string = PASSWORD): Promise<Response> {
  return post("/sign-in/email", { email: ana.email, password });
}

describe("invitación", (): void => {
  it("activa a la persona, permite entrar y el enlace no se reutiliza", async (): Promise<void> => {
    const token: string = await newToken(ana);
    expect(await findAccessLinkOwner(token)).toMatchObject({
      email: "ana@abona.gt",
      isInvitation: true,
    });

    expect((await post("/reset-password", { token, newPassword: PASSWORD })).status).toBe(200);
    expect(await findUserStatus(ana.id)).toBe("active");
    expect(await findAccessLinkOwner(token)).toBeNull();
    expect((await post("/reset-password", { token, newPassword: "otra-clave-12" })).status).toBe(400);

    const session: Response = await signIn();
    expect(session.status).toBe(200);
    const current: Awaited<ReturnType<Auth["api"]["getSession"]>> = await auth.api.getSession({
      headers: new Headers({ cookie: cookiesOf(session) }),
    });
    expect(current?.user).toMatchObject({ roles: ["deudor"], status: "active" });
  });

  it("guarda el token como hash", async (): Promise<void> => {
    const token: string = await newToken(ana);
    const stored: object | null = await mongoose.connection.collection("verifications").findOne();
    expect(stored).not.toBeNull();
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it("rechaza contraseñas cortas en el servidor", async (): Promise<void> => {
    const response: Response = await post("/reset-password", {
      token: await newToken(ana),
      newPassword: "corta",
    });
    expect(response.status).toBe(400);
    expect(await findUserStatus(ana.id)).toBe("invited");
  });
});

describe("restablecer acceso", (): void => {
  it("cierra las sesiones y anula el enlace anterior", async (): Promise<void> => {
    await acceptInvitation();
    const cookie: string = cookiesOf(await signIn());
    const active: UserListItem = { ...ana, status: "active" };
    const oldToken: string = await newToken(active);

    await prepareAccessReset(ACTOR_ID, ana.id);

    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
    expect(await findAccessLinkOwner(oldToken)).toBeNull();
    expect(await findAccessLinkOwner(await newToken(active))).toMatchObject({ isInvitation: false });
  });
});

describe("usuario desactivado", (): void => {
  it("pierde sus sesiones de inmediato y no puede volver a entrar", async (): Promise<void> => {
    await acceptInvitation();
    const cookie: string = cookiesOf(await signIn());
    const token: string = await newToken(ana);

    await setUserStatus(ACTOR_ID, ana.id, false);

    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
    expect(await findAccessLinkOwner(token)).toBeNull();
    const response: Response = await signIn();
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "USER_DISABLED" });
  });

  it("puede entrar con su contraseña al reactivarlo", async (): Promise<void> => {
    await acceptInvitation();
    await setUserStatus(ACTOR_ID, ana.id, false);
    expect((await setUserStatus(ACTOR_ID, ana.id, true)).status).toBe("active");
    expect((await signIn()).status).toBe(200);
  });
});

describe("superficie pública", (): void => {
  it("no permite registrarse", async (): Promise<void> => {
    const response: Response = await post("/sign-up/email", {
      name: "Intruso",
      email: "intruso@abona.gt",
      password: PASSWORD,
      roles: ["admin"],
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(await mongoose.connection.collection("users").countDocuments()).toBe(1);
  });

  it("no permite cambiarse el rol desde la API de autenticación", async (): Promise<void> => {
    await acceptInvitation();
    const cookie: string = cookiesOf(await signIn());
    const response: Response = await post("/update-user", { roles: ["admin"] }, { cookie });
    expect(response.status).toBe(404);
  });

  it("limita los intentos de acceso", async (): Promise<void> => {
    await acceptInvitation();
    const statuses: number[] = [];
    for (let attempt: number = 0; attempt < 6; attempt += 1) {
      statuses.push((await signIn("incorrecta")).status);
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  });
});

describe("acceso con Google", (): void => {
  beforeEach((): void => {
    auth = createAuth(mongoose, {
      ...getEnv(),
      GOOGLE_CLIENT_ID: "cliente",
      GOOGLE_CLIENT_SECRET: "secreto",
    });
  });

  afterEach((): void => {
    vi.unstubAllGlobals();
  });

  /** Recorre el flujo real; solo se simula la respuesta de Google. */
  async function signInWithGoogle(email: string, emailVerified: boolean = true): Promise<Response> {
    const start: Response = await post("/sign-in/social", {
      provider: "google",
      callbackURL: "/",
      errorCallbackURL: "/login",
    });
    const { url }: { url: string } = await start.json();
    const state: string = new URL(url).searchParams.get("state")!;

    const now: number = Math.floor(Date.now() / 1000);
    const claims: object = {
      iss: "https://accounts.google.com",
      aud: "cliente",
      sub: `google-${email}`,
      email,
      email_verified: emailVerified,
      name: "Nombre de Google",
      iat: now,
      exp: now + 3600,
    };
    const encode = (value: object): string =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const idToken: string = `${encode({ alg: "RS256", typ: "JWT" })}.${encode(claims)}.firma`;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (): Promise<Response> =>
        Response.json({ access_token: "acceso", id_token: idToken, expires_in: 3600 }),
      ),
    );
    return auth.handler(
      new Request(`${ORIGIN}/api/auth/callback/google?code=codigo&state=${state}`, {
        headers: { cookie: cookiesOf(start), "x-forwarded-for": "203.0.113.7" },
      }),
    );
  }

  it("activa a una persona invitada con el mismo correo", async (): Promise<void> => {
    const response: Response = await signInWithGoogle("ana@abona.gt");
    expect(response.headers.get("location")).toBe("/");
    expect(cookiesOf(response)).toContain("session_token");
    expect(await findUserStatus(ana.id)).toBe("active");
  });

  it("rechaza un correo sin invitación", async (): Promise<void> => {
    const response: Response = await signInWithGoogle("otra@abona.gt");
    expect(response.headers.get("location")).toContain("/login?error=signup_disabled");
    expect(await mongoose.connection.collection("users").countDocuments()).toBe(1);
  });

  it("rechaza un correo que Google no verificó", async (): Promise<void> => {
    const response: Response = await signInWithGoogle("ana@abona.gt", false);
    expect(response.headers.get("location")).toContain("/login?error=");
    expect(await findUserStatus(ana.id)).toBe("invited");
  });

  it("rechaza a un usuario desactivado", async (): Promise<void> => {
    await setUserStatus(ACTOR_ID, ana.id, false);
    const response: Response = await signInWithGoogle("ana@abona.gt");
    expect(cookiesOf(response)).not.toContain("session_token");
    expect(response.headers.get("location")).toContain("/login?error=USER_DISABLED");
  });
});
