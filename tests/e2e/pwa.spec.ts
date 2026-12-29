import {
  devices,
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type Response,
} from "@playwright/test";

const PASSWORD: string = "una-clave-para-pruebas";

async function shoot(page: Page, name: string): Promise<void> {
  const directory: string | undefined = process.env.SCREENSHOTS_DIR;
  if (directory) await page.screenshot({ path: `${directory}/${name}.png`, animations: "disabled" });
}

async function register(page: Page, username: string): Promise<void> {
  await page.goto("/registro");
  await page.getByLabel("Nombre", { exact: true }).fill("Carla Acreedora");
  await page.getByLabel("Usuario").fill(username);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Repite la contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL("**/acreedor");
}

async function waitForWorker(page: Page): Promise<void> {
  await page.waitForFunction((): boolean => navigator.serviceWorker.controller !== null);
}

test("se instala y avisa cuando no hay conexión", async ({
  browser,
}: {
  browser: Browser;
}): Promise<void> => {
  const context: BrowserContext = await browser.newContext();
  const creditor: Page = await context.newPage();
  await register(creditor, "carla");

  await test.step("el service worker no guarda páginas ni datos", async (): Promise<void> => {
    await waitForWorker(creditor);
    await creditor.goto("/acreedor/cuentas");
    const cached: string[] = await creditor.evaluate(async (): Promise<string[]> => {
      const paths: string[] = [];
      for (const name of await caches.keys()) {
        for (const request of await (await caches.open(name)).keys()) paths.push(new URL(request.url).pathname);
      }
      return paths;
    });
    expect(cached).toContain("/sin-conexion");
    expect(cached.filter((path: string): boolean => !path.startsWith("/_next/static/"))).toEqual(["/sin-conexion"]);
  });

  await test.step("las redirecciones siguen funcionando", async (): Promise<void> => {
    await creditor.goto("/");
    await expect(creditor).toHaveURL(/\/acreedor$/);
    const google: Promise<unknown> = creditor.waitForRequest(/^https:\/\/accounts\.google\.com\//);
    await creditor.goto("/api/drive/connect").catch((): null => null);
    await google;
    await creditor.goto("/acreedor/cuentas");
  });

  await test.step("sin conexión muestra el aviso y al volver abre la misma página", async (): Promise<void> => {
    await context.setOffline(true);
    await creditor.reload();
    await expect(creditor.getByRole("heading", { name: "No tienes conexión" })).toBeVisible();
    await expect(creditor).toHaveURL(/\/acreedor\/cuentas$/);
    const font: string = await creditor.evaluate((): string => getComputedStyle(document.body).fontFamily);
    expect(font).toContain("Geist");
    await shoot(creditor, "sin-conexion-movil");
    await context.setOffline(false);
    await creditor.getByRole("link", { name: "Reintentar" }).click();
    await expect(creditor.getByRole("heading", { name: "No tienes conexión" })).toBeHidden();
    await expect(creditor).toHaveURL(/\/acreedor\/cuentas$/);
  });

  await test.step("en un iPhone explica cómo instalarla", async (): Promise<void> => {
    const phone: Page = await (
      await browser.newContext({
        userAgent: devices["iPhone 15"].userAgent,
        storageState: await context.storageState(),
      })
    ).newPage();
    await phone.goto("/acreedor");
    await phone.getByRole("button", { name: "Tu cuenta" }).click();
    await phone.getByRole("menuitem", { name: "Instalar aplicación" }).click();
    await expect(phone.getByText("Elige “Agregar a inicio”.")).toBeVisible();
    await shoot(phone, "instalar-iphone-movil");
  });

  await test.step("la política de contenido llega a las páginas", async (): Promise<void> => {
    const response: Response | null = await creditor.goto("/acreedor");
    expect(response?.headers()["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
    await expect(creditor.locator('link[rel="manifest"]')).toHaveCount(1);
  });
});
