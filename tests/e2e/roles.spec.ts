import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { MongoClient } from "mongodb";
import {
  devices,
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";

const PASSWORD: string = "una-clave-para-pruebas";
const BASE_URL: string = "http://localhost:3100";
const MONGO_BASE: string = process.env.TEST_MONGODB_URI ?? "mongodb://localhost:27018/?directConnection=true";
const WIDTHS: readonly number[] = [360, 768, 1024];
const VIEWS: readonly string[] = ["/acreedor", "/deudor"];

/** Sufijo aleatorio: los nombres de usuario no chocan con otras corridas y sirven para hallar la base. */
const suffix: string = randomUUID().slice(0, 6);
const CREDITOR_USER: string = `acreedor${suffix}`;
const ADMIN_USER: string = `marta${suffix}`;
const DEBTOR_USER: string = `ana${suffix}`;
const DEBTOR_EMAIL: string = "ana.deudora@example.com";

/** Lo que el servidor de pruebas recibe en su entorno (ver playwright.config.ts). */
const SERVER_ENV: Record<string, string> = {
  BETTER_AUTH_URL: BASE_URL,
  BETTER_AUTH_SECRET: "secreto-solo-para-pruebas-0123456789",
  GOOGLE_CLIENT_ID: "123456-pruebas.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "secreto-de-google-para-pruebas",
  NEXT_PUBLIC_GOOGLE_PICKER_API_KEY: "clave-de-picker-para-pruebas",
  TOKEN_ENCRYPTION_KEY: "clave-solo-para-pruebas-0123456789abc",
  CONTACT_EMAIL: "contacto@example.com",
  LINK_SIGNING_SECRET: "firma-solo-para-pruebas-0123456789abc",
};

const execFileAsync: typeof execFile.__promisify__ = promisify(execFile);

/**
 * La base de la corrida la nombra playwright.config.ts con Date.now(), y las pruebas no lo ven.
 * Se busca la base que tiene al acreedor de esta corrida: su usuario es aleatorio y único.
 */
async function databaseUrlWithUser(username: string): Promise<string> {
  const client: MongoClient = new MongoClient(MONGO_BASE);
  try {
    const { databases }: { databases: { name: string }[] } = await client
      .db("admin")
      .admin()
      .listDatabases({ nameOnly: true });
    const found: string[] = [];
    for (const { name } of databases) {
      if (!/^abona_e2e_\d+$/.test(name)) continue;
      if ((await client.db(name).collection("users").countDocuments({ username })) > 0) found.push(name);
    }
    if (found.length !== 1) throw new Error(`Se esperaba una base con ${username} y hubo ${found.length}`);
    const url: URL = new URL(MONGO_BASE);
    url.pathname = `/${found[0]}`;
    return url.toString();
  } finally {
    await client.close();
  }
}

/** Crea al admin con el mismo script que `npm run admin:create`, apuntado a la base de la corrida. */
async function createAdmin(databaseUrl: string): Promise<string> {
  const { stdout }: { stdout: string } = await execFileAsync(
    process.execPath,
    ["--conditions=react-server", "--import", "tsx", "scripts/create-admin.ts", "--username", ADMIN_USER, "--name", "Marta Admin"],
    { cwd: process.cwd(), env: { ...process.env, ...SERVER_ENV, MONGODB_URI: databaseUrl } },
  );
  const link: RegExpMatchArray | null = stdout.match(/https?:\/\/\S+\/acceso\/\S+/);
  if (!link) throw new Error("create-admin no imprimió el enlace de acceso");
  return link[0];
}

async function newPage(browser: Browser): Promise<Page> {
  return (await browser.newContext({ serviceWorkers: "block" })).newPage();
}

/** Quien recibe un enlace de acceso crea su contraseña y entra. */
async function setPasswordFromLink(page: Page, link: string, home: string): Promise<void> {
  await page.goto(link);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Repite la contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Guardar y entrar" }).click();
  await page.waitForURL(`**${home}`);
}

function principalLinks(page: Page): Locator {
  return page.getByRole("navigation", { name: "Principal" }).getByRole("link");
}

function viewLinks(page: Page): Locator {
  return page.getByRole("navigation", { name: "Vista" }).getByRole("link");
}

/** Medidas del encabezado y de la barra, sin cambiar la página. */
interface LayoutReport {
  innerWidth: number;
  docOverflow: number;
  barOverflow: number;
  listOverflow: number;
  vistaOverflow: number;
  outside: string[];
  overlaps: string[];
  items: string[];
}

async function measureLayout(page: Page): Promise<LayoutReport> {
  return page.evaluate((): LayoutReport => {
    const header: HTMLElement | null = document.querySelector("header");
    const list: HTMLElement | null = document.querySelector('nav[aria-label="Principal"] ul');
    const vista: HTMLElement | null = document.querySelector('nav[aria-label="Vista"]');
    if (!header || !list) throw new Error("Falta el encabezado o la barra Principal");
    const bar: HTMLElement = header.firstElementChild as HTMLElement;
    const parts: HTMLElement[] = Array.from(bar.children) as HTMLElement[];
    const names: string[] = parts.map((element: HTMLElement): string => {
      const label: string | null = element.getAttribute("aria-label");
      return label ? `${element.tagName.toLowerCase()}[${label}]` : element.tagName.toLowerCase();
    });
    const rects: DOMRect[] = parts.map((element: HTMLElement): DOMRect => element.getBoundingClientRect());
    const outside: string[] = [];
    const overlaps: string[] = [];
    const width: number = window.innerWidth;
    rects.forEach((rect: DOMRect, index: number): void => {
      if (rect.left < -0.5 || rect.right > width + 0.5) outside.push(names[index] ?? "?");
    });
    for (let first: number = 0; first < rects.length; first += 1) {
      for (let second: number = first + 1; second < rects.length; second += 1) {
        const a: DOMRect = rects[first]!;
        const b: DOMRect = rects[second]!;
        const crosses: boolean =
          a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
        if (crosses) overlaps.push(`${names[first]} con ${names[second]}`);
      }
    }
    const root: HTMLElement = document.documentElement;
    return {
      innerWidth: width,
      docOverflow: root.scrollWidth - root.clientWidth,
      barOverflow: bar.scrollWidth - bar.clientWidth,
      listOverflow: list.scrollWidth - list.clientWidth,
      vistaOverflow: vista ? vista.scrollWidth - vista.clientWidth : 0,
      outside,
      overlaps,
      items: names,
    };
  });
}

/** Mide /acreedor y /deudor en cada ancho. Con `shots` y SCREENSHOTS_DIR, deja capturas en 360 y 768. */
async function checkLayouts(page: Page, state: string, shots: boolean): Promise<void> {
  for (const width of WIDTHS) {
    for (const view of VIEWS) {
      await page.setViewportSize({ width, height: 780 });
      await page.goto(view);
      await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
      const report: LayoutReport = await measureLayout(page);
      const label: string = `${state} ${width}px ${view}`;
      expect.soft(report.innerWidth, `${label}: el ancho aplicado`).toBe(width);
      expect.soft(report.docOverflow, `${label}: desbordamiento del documento`).toBeLessThanOrEqual(0);
      expect.soft(report.listOverflow, `${label}: desbordamiento de la barra Principal`).toBeLessThanOrEqual(0);
      expect.soft(report.barOverflow, `${label}: desbordamiento del encabezado`).toBeLessThanOrEqual(0);
      expect.soft(report.vistaOverflow, `${label}: desbordamiento del selector`).toBeLessThanOrEqual(0);
      expect.soft(report.outside, `${label}: elementos fuera de la pantalla`).toEqual([]);
      expect.soft(report.overlaps, `${label}: elementos encimados`).toEqual([]);
      const directory: string | undefined = process.env.SCREENSHOTS_DIR;
      if (directory && shots && (width === 360 || width === 768)) {
        await page.screenshot({ path: `${directory}/${state}-${width}-${view.slice(1)}.png`, animations: "disabled" });
      }
    }
  }
}

test("roles: el admin agrega un rol y la deudora cambia de vista sin volver a entrar", async ({ browser }: { browser: Browser }): Promise<void> => {
  const creditor: Page = await newPage(browser);
  const admin: Page = await newPage(browser);
  const debtor: Page = await newPage(browser);

  await test.step("un acreedor se registra; con eso la base de la corrida existe", async (): Promise<void> => {
    await creditor.goto("/registro");
    await creditor.getByLabel("Nombre", { exact: true }).fill("Carla Acreedora");
    await creditor.getByLabel("Usuario").fill(CREDITOR_USER);
    await creditor.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
    await creditor.getByLabel("Repite la contraseña").fill(PASSWORD);
    await creditor.getByRole("button", { name: "Crear cuenta" }).click();
    await creditor.waitForURL("**/acreedor");
  });

  let adminLink: string = "";
  await test.step("se crea el admin en esa base con el script del proyecto", async (): Promise<void> => {
    adminLink = await createAdmin(await databaseUrlWithUser(CREDITOR_USER));
    await setPasswordFromLink(admin, adminLink, "/admin/usuarios");
  });

  await test.step("el acreedor invita a Ana con su correo", async (): Promise<void> => {
    await creditor.goto("/acreedor/deudores/nuevo");
    await creditor.getByLabel("Nombre", { exact: true }).fill("Ana López");
    await creditor.getByLabel("Usuario").fill(DEBTOR_USER);
    await creditor.getByLabel("Correo (opcional)").fill(DEBTOR_EMAIL);
    await creditor.getByRole("button", { name: "Agregar deudor" }).click();
    const link: string = await creditor.getByLabel("Enlace de acceso").inputValue();
    await setPasswordFromLink(debtor, link, "/deudor");
  });

  await test.step("Ana solo tiene un rol: no hay selector y la barra muestra sus secciones", async (): Promise<void> => {
    await expect(debtor.getByRole("navigation", { name: "Vista" })).toHaveCount(0);
    await expect(principalLinks(debtor)).toHaveText(["Mis saldos", "Depositar"]);
  });

  await test.step("el admin le agrega el rol Acreedor desde Usuarios > Editar", async (): Promise<void> => {
    await admin.goto("/admin/usuarios");
    await admin.getByRole("button", { name: "Acciones para Ana López" }).click();
    await admin.getByRole("menuitem", { name: "Editar" }).click();
    const dialog: Locator = admin.getByRole("dialog", { name: "Editar usuario" });
    await expect(dialog.getByLabel("Correo (opcional)")).toHaveValue(DEBTOR_EMAIL);
    const acreedor: Locator = dialog.getByRole("checkbox", { name: "Acreedor", exact: true });
    await acreedor.click();
    await expect(acreedor).toHaveAttribute("aria-checked", "true");
    await dialog.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(dialog).toBeHidden();
    await expect(admin.getByText(DEBTOR_EMAIL)).toBeVisible();
  });

  await test.step("Ana, sin volver a entrar, ve el selector y cambia entre vistas", async (): Promise<void> => {
    await debtor.goto("/deudor");
    const views: Locator = viewLinks(debtor);
    await expect(views).toHaveText(["Me deben", "Debo"]);
    await expect(views.filter({ hasText: "Debo" })).toHaveAttribute("aria-current", "true");
    await expect(principalLinks(debtor)).toHaveText(["Mis saldos", "Depositar"]);

    await views.filter({ hasText: "Me deben" }).click();
    await debtor.waitForURL("**/acreedor");
    await expect(views.filter({ hasText: "Me deben" })).toHaveAttribute("aria-current", "true");
    await expect(principalLinks(debtor)).toHaveText(["Resumen", "Cuentas", "Depósitos", "Deudores"]);

    await views.filter({ hasText: "Debo" }).click();
    await debtor.waitForURL("**/deudor");
    await expect(principalLinks(debtor)).toHaveText(["Mis saldos", "Depositar"]);
  });

  // El diseño se mide en 2x, como en el teléfono: otro contexto con la misma sesión de Ana.
  const hiDpi: BrowserContext = await browser.newContext({
    ...devices["Pixel 7"],
    deviceScaleFactor: 2,
    locale: "es-GT",
    timezoneId: "America/Guatemala",
    serviceWorkers: "block",
    storageState: await debtor.context().storageState(),
  });
  const measured: Page = await hiDpi.newPage();

  await test.step("sin desbordamiento con dos roles (acreedor y deudor), en 360, 768 y 1024", async (): Promise<void> => {
    await checkLayouts(measured, "dos-roles", true);
  });

  await test.step("el admin le agrega el rol Admin: Ana tiene los tres roles", async (): Promise<void> => {
    await admin.goto("/admin/usuarios");
    await admin.getByRole("button", { name: "Acciones para Ana López" }).click();
    await admin.getByRole("menuitem", { name: "Editar" }).click();
    const dialog: Locator = admin.getByRole("dialog", { name: "Editar usuario" });
    await expect(dialog.getByLabel("Correo (opcional)")).toHaveValue(DEBTOR_EMAIL);
    await dialog.getByRole("checkbox", { name: "Admin", exact: true }).click();
    await dialog.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(dialog).toBeHidden();
    await expect(admin.getByText(DEBTOR_EMAIL)).toBeVisible();
  });

  await test.step("sin desbordamiento con los tres roles, en 360, 768 y 1024", async (): Promise<void> => {
    await checkLayouts(measured, "tres-roles", true);
  });

  await hiDpi.close();
});
