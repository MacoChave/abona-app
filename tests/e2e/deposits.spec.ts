import { readFile } from "node:fs/promises";
import {
  expect,
  test,
  type APIResponse,
  type Browser,
  type ConsoleMessage,
  type Download,
  type Locator,
  type Page,
  type Request,
  type Response,
  type Route,
} from "@playwright/test";

const PASSWORD: string = "una-clave-para-pruebas";

/** Captura mayor que 4 MB, como la foto de un teléfono, para que el navegador la reduzca. */
async function largePhoto(page: Page): Promise<Buffer> {
  const base64: string = await page.evaluate(async (): Promise<string> => {
    const canvas: HTMLCanvasElement = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1600;
    const context: CanvasRenderingContext2D = canvas.getContext("2d")!;
    const image: ImageData = context.createImageData(1600, 1600);
    for (let index: number = 0; index < image.data.length; index += 4) {
      image.data[index] = Math.random() * 255;
      image.data[index + 1] = Math.random() * 255;
      image.data[index + 2] = Math.random() * 255;
      image.data[index + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL("image/png").split(",")[1] ?? "";
  });
  return Buffer.from(base64, "base64");
}

/** Hace de Google: acepta el permiso y regresa con el mismo `state`. */
async function acceptGoogleConsent(page: Page): Promise<void> {
  await page.route("**/api/drive/connect", async (route: Route): Promise<void> => {
    const response: APIResponse = await route.fetch({ maxRedirects: 0 });
    const consent: URL = new URL(response.headers().location ?? "");
    expect(consent.hostname).toBe("accounts.google.com");
    expect(consent.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.file");
    const callback: URL = new URL(consent.searchParams.get("redirect_uri") ?? "");
    callback.search = new URLSearchParams({
      state: consent.searchParams.get("state") ?? "",
      code: "codigo-de-prueba",
    }).toString();
    await route.fulfill({
      status: 302,
      headers: { location: callback.toString(), "set-cookie": response.headers()["set-cookie"] ?? "" },
    });
  });
}

/** Hace de Google Picker: una ventana con un botón para elegir la carpeta y otro para cerrar. */
async function fakePicker(page: Page): Promise<void> {
  const script: string = `
    let fileIds, callback;
    const chain = (extra) => new Proxy(extra, { get: (target, name, self) => target[name] ?? (() => self) });
    window.google = { picker: {
      ViewId: { DOCS: "docs" },
      Action: { PICKED: "picked", CANCEL: "cancel" },
      DocsView: function () { return chain({ setFileIds(ids) { fileIds = ids; return this; } }); },
      PickerBuilder: function () { return chain({
        setCallback(value) { callback = value; return this; },
        build: () => ({ setVisible() {
          const add = (text, response) => {
            const button = document.createElement("button");
            button.textContent = text;
            button.onclick = () => { box.remove(); callback(response); };
            box.append(button);
          };
          const box = document.createElement("div");
          box.style = "position:fixed;top:0;left:0;z-index:99";
          add("Google: elegir", { action: "picked", docs: [{ id: fileIds }] });
          add("Google: cerrar", { action: "cancel" });
          document.body.append(box);
        } }),
      }); },
    } };
    window.gapi = { load: (name, { callback }) => callback() };`;
  await page.route("https://apis.google.com/js/api.js", (route: Route): Promise<void> =>
    route.fulfill({ contentType: "text/javascript", body: script }),
  );
}

/** Deja una captura si SCREENSHOTS_DIR está definido. */
async function shoot(page: Page, name: string): Promise<void> {
  const directory: string | undefined = process.env.SCREENSHOTS_DIR;
  if (directory) await page.screenshot({ path: `${directory}/${name}.png`, fullPage: true, animations: "disabled" });
}

/** Lo que la política de contenido bloqueó en cualquiera de las páginas. */
const cspViolations: string[] = [];

/** Sin service worker: sus peticiones no pasan por `page.route`. Se prueba en pwa.spec.ts. */
async function newPage(browser: Browser): Promise<Page> {
  const page: Page = await (await browser.newContext({ serviceWorkers: "block" })).newPage();
  page.on("console", (message: ConsoleMessage): void => {
    if (message.text().includes("Content Security Policy")) cspViolations.push(message.text());
  });
  return page;
}

/** Hace lo mismo que Android al compartir: un POST del archivo a la dirección del manifest. */
async function share(page: Page, name: string, content: Buffer): Promise<void> {
  await page.evaluate((): void => {
    const form: HTMLFormElement = document.createElement("form");
    form.method = "post";
    form.enctype = "multipart/form-data";
    form.action = "/compartir/archivo";
    form.innerHTML = '<input type="file" name="file" aria-label="Compartir"><button>Enviar a Abona</button>';
    document.body.prepend(form);
  });
  await page.getByLabel("Compartir").setInputFiles({ name, mimeType: "image/png", buffer: content });
  await page.getByRole("button", { name: "Enviar a Abona" }).click();
  await page.waitForURL("**/deudor/depositar*");
}

function chosenFile(input: Locator): Promise<string | undefined> {
  return input.evaluate((node: Element): string | undefined => (node as HTMLInputElement).files?.[0]?.name);
}

test("del registro al enlace del deudor", async ({ browser }: { browser: Browser }): Promise<void> => {
  const creditor: Page = await newPage(browser);
  const debtor: Page = await newPage(browser);

  await test.step("el acreedor se registra y conecta su Drive", async (): Promise<void> => {
    await creditor.goto("/registro");
    await creditor.getByLabel("Nombre", { exact: true }).fill("Carlos Acreedor");
    await creditor.getByLabel("Usuario").fill("carlos");
    await creditor.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
    await creditor.getByLabel("Repite la contraseña").fill(PASSWORD);
    await creditor.getByRole("button", { name: "Crear cuenta" }).click();
    await creditor.waitForURL("**/acreedor");

    await creditor.goto("/api/drive/callback?state=falso&code=x");
    await expect(creditor.getByText("No se pudo conectar con Google")).toBeVisible();

    await acceptGoogleConsent(creditor);
    await creditor.goto("/acreedor/drive");
    await creditor.getByRole("link", { name: "Conectar Google Drive" }).click();
    await expect(creditor.getByText("acreedor@example.com")).toBeVisible();
    const session: APIResponse = await creditor.request.get("/api/auth/get-session");
    expect(await session.text()).not.toContain("refreshTokenEnc");
  });

  await test.step("agrega a la deudora y ella crea su contraseña", async (): Promise<void> => {
    await creditor.goto("/acreedor/deudores/nuevo");
    await creditor.getByLabel("Nombre", { exact: true }).fill("Ana Deudora");
    await creditor.getByLabel("Usuario").fill("ana");
    await creditor.getByRole("button", { name: /agregar|crear/i }).click();
    await debtor.goto(await creditor.getByLabel("Enlace de acceso").inputValue());
    await debtor.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
    await debtor.getByLabel("Repite la contraseña").fill(PASSWORD);
    await debtor.getByRole("button", { name: "Guardar y entrar" }).click();
    await debtor.waitForURL("**/deudor");
    await expect(debtor.getByText("No tienes cuentas activas.")).toBeVisible();
  });

  await test.step("crea un gasto de Q100 para ella", async (): Promise<void> => {
    await creditor.goto("/acreedor/cuentas/nueva");
    await creditor.getByLabel(/nombre/i).first().fill("Cena de fin de año");
    await creditor.getByLabel("Ana Deudora").check();
    await creditor.getByRole("textbox", { name: /total/i }).fill("100");
    await creditor.getByRole("button", { name: "Crear cuenta" }).click();
    await creditor.waitForURL(/\/acreedor\/cuentas\/[a-f\d]{24}$/);
  });

  await test.step("la página de la cuenta le dice a Google el dominio, para que acepte la clave de Picker", async (): Promise<void> => {
    await creditor.route("https://docs.google.com/**", (route: Route): Promise<void> => route.fulfill({ body: "" }));
    const frame: Promise<Request> = creditor.waitForRequest("https://docs.google.com/picker");
    await creditor.evaluate((): void => {
      const iframe: HTMLIFrameElement = document.createElement("iframe");
      iframe.src = "https://docs.google.com/picker";
      document.body.append(iframe);
      iframe.onload = (): void => iframe.remove();
    });
    expect(await (await frame).headerValue("referer")).toBe(`${new URL(creditor.url()).origin}/`);
  });

  await test.step("pega el enlace de la carpeta de la cuenta y la autoriza en Google", async (): Promise<void> => {
    await fakePicker(creditor);
    const link: Locator = creditor.getByLabel("Enlace de la carpeta");
    const save: Locator = creditor.getByRole("button", { name: "Guardar carpeta" });
    await link.fill("https://ejemplo.com/carpeta");
    await save.click();
    await expect(creditor.getByText(/Pega el enlace de una carpeta/)).toBeVisible();
    await link.fill("https://drive.google.com/drive/folders/carpeta-de-la-cena?usp=sharing");
    await expect(creditor.getByText(/Pega el enlace de una carpeta/)).toBeHidden();
    await shoot(creditor, "carpeta-movil");
    await save.click();
    await creditor.getByRole("button", { name: "Google: elegir" }).click();
    await expect(creditor.getByRole("link", { name: "Abrir en Drive" })).toHaveAttribute(
      "href",
      "https://drive.google.com/drive/folders/carpeta-de-la-cena",
    );
    await expect(link).toBeHidden();
  });

  await test.step("la deudora envía una foto de más de 4 MB", async (): Promise<void> => {
    await debtor.goto("/deudor/depositar");
    await debtor.getByRole("button", { name: "Enviar depósito" }).click();
    await expect(debtor.getByText("Elige la foto, captura o PDF")).toBeVisible();
    await debtor.reload();

    const photo: Buffer = await largePhoto(debtor);
    expect(photo.byteLength).toBeGreaterThan(4 * 1024 * 1024);
    await debtor.getByLabel("Foto, captura o PDF").setInputFiles({
      name: "captura.png",
      mimeType: "image/png",
      buffer: photo,
    });
    await debtor.getByLabel("Monto").fill("40");
    await debtor.getByLabel("Banco (opcional)").fill("Banrural");
    await debtor.getByLabel("Número de referencia (opcional)").fill("778899");
    await shoot(debtor, "depositar-movil");
    await debtor.getByRole("button", { name: "Enviar depósito" }).click();
    await debtor.waitForURL("**/deudor");
    await expect(debtor.getByText("Pendiente", { exact: true })).toBeVisible();
    await expect(debtor.getByRole("link", { name: /Cena de fin de año/ })).toContainText("Q100.00");
  });

  await test.step("en Android, comparte otra captura desde la aplicación del banco", async (): Promise<void> => {
    const phone: Page = await (
      await browser.newContext({ storageState: await debtor.context().storageState() })
    ).newPage();
    await phone.goto("/deudor");
    await phone.waitForFunction((): boolean => navigator.serviceWorker.controller !== null);
    await share(phone, "transferencia.png", await phone.screenshot());
    const input: Locator = phone.getByLabel("Foto, captura o PDF");
    await expect.poll((): Promise<string | undefined> => chosenFile(input)).toBe("transferencia.png");
    await expect(phone).toHaveURL(/\/deudor\/depositar$/);
    await shoot(phone, "compartido-movil");
    // El comprobante no se queda guardado en el teléfono.
    expect(await phone.evaluate((): Promise<boolean> => caches.has("abona-compartido"))).toBe(false);
    await phone.reload();
    await expect(input).toBeVisible();
    expect(await chosenFile(input)).toBeUndefined();
    await phone.context().close();
  });

  await test.step("el acreedor ve el comprobante y lo aprueba", async (): Promise<void> => {
    await creditor.goto("/acreedor/cuentas");
    await creditor.getByRole("link", { name: "1 depósito por revisar" }).click();
    await creditor.getByRole("button", { name: "Ver comprobante" }).click();
    const image: Locator = creditor.getByRole("img", { name: "Comprobante del depósito" });
    await expect
      .poll((): Promise<number> => image.evaluate((node: Element): number => (node as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    await creditor.keyboard.press("Escape");
    await creditor.getByRole("button", { name: "Aprobar" }).click();
    await creditor.getByRole("alertdialog").getByRole("button", { name: "Aprobar" }).click();
    await expect(creditor.getByText("No hay depósitos por revisar.")).toBeVisible();
  });

  await test.step("la deudora ve su saldo nuevo y un aviso si repite el depósito", async (): Promise<void> => {
    await debtor.reload();
    await expect(debtor.getByText("Aprobado", { exact: true })).toBeVisible();
    await expect(debtor.getByRole("link", { name: /Cena de fin de año/ })).toContainText("Q60.00");

    await debtor.goto("/deudor/depositar");
    await debtor.getByText("Ingresar a mano").click();
    await debtor.getByLabel("Monto").fill("60");
    await debtor.getByLabel("Banco", { exact: true }).fill("banrural");
    await debtor.getByLabel("Número de referencia", { exact: true }).fill("77-88-99");
    await debtor.getByRole("button", { name: "Enviar depósito" }).click();
    await expect(debtor.getByText(/Ya hay un depósito/)).toBeVisible();
    await debtor.getByRole("button", { name: "Es otro depósito, enviarlo igual" }).click();
    await debtor.waitForURL("**/deudor");
  });

  await test.step("el acreedor rechaza ese y anula el anterior", async (): Promise<void> => {
    await creditor.goto("/acreedor/depositos");
    await expect(creditor.getByText(/Posible repetido/)).toBeVisible();
    await shoot(creditor, "bandeja-movil");
    await creditor.getByRole("button", { name: "Rechazar" }).click();
    await creditor.getByLabel("Motivo").fill("Es el mismo del otro día");
    await creditor.getByRole("button", { name: "Rechazar depósito" }).click();
    await expect(creditor.getByText("No hay depósitos por revisar.")).toBeVisible();

    await creditor.getByRole("link", { name: "Aprobados" }).click();
    await creditor.getByRole("button", { name: "Anular" }).click();
    await creditor.getByLabel("Motivo").fill("El banco lo devolvió");
    await creditor.getByRole("button", { name: "Anular depósito" }).click();
    await expect(creditor.getByText("Todavía no hay depósitos aprobados.")).toBeVisible();
    await debtor.reload();
    await expect(debtor.getByRole("link", { name: /Cena de fin de año/ })).toContainText("Q100.00");
    await expect(debtor.getByText("Motivo: Es el mismo del otro día")).toBeVisible();
    await shoot(debtor, "deudor-movil");
  });

  await test.step("el acreedor registra un pago en efectivo desde la cuenta", async (): Promise<void> => {
    await creditor.goto("/acreedor/cuentas");
    await creditor.getByRole("link", { name: /Cena de fin de año/ }).click();
    await creditor.getByRole("button", { name: "Registrar depósito" }).click();
    const dialog: Locator = creditor.getByRole("dialog");
    await dialog.getByText("Ingresar a mano").click();
    await dialog.getByLabel("Monto").fill("100");
    await dialog.getByRole("button", { name: "Registrar depósito" }).click();
    await expect(dialog).toBeHidden();
    await expect(creditor.getByText("Q0.00").first()).toBeVisible();
    await shoot(creditor, "cuenta-movil");
    await creditor.goto("/acreedor/drive");
    await shoot(creditor, "drive-movil");
  });

  await test.step("el resumen muestra el préstamo atrasado y descarga el CSV", async (): Promise<void> => {
    await creditor.goto("/acreedor/cuentas/nueva");
    await creditor.getByText("Préstamo a cuotas").click();
    await creditor.getByLabel(/nombre/i).first().fill("Préstamo de la moto");
    await creditor.getByLabel("Ana Deudora").check();
    await creditor.getByLabel("Monto prestado").fill("1000");
    await creditor.getByLabel("Entregado el").fill("2025-12-15");
    await creditor.getByLabel("Cuotas", { exact: true }).fill("4");
    await creditor.getByLabel("Primer vencimiento").fill("2026-01-15");
    await creditor.getByRole("button", { name: "Crear cuenta" }).click();
    await creditor.waitForURL(/\/acreedor\/cuentas\/[a-f\d]{24}$/);

    await creditor.goto("/acreedor");
    await expect(creditor.getByRole("heading", { name: "Deudores atrasados" })).toBeVisible();
    await expect(creditor.getByText("4 cuotas de préstamo vencidas")).toBeVisible();
    await shoot(creditor, "resumen-movil");
    const [download]: [Download, void] = await Promise.all([
      creditor.waitForEvent("download"),
      creditor.getByRole("link", { name: "Descargar CSV" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^abona-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(await readFile(await download.path(), "utf8")).toContain("Préstamo de la moto,Préstamo a cuotas,Activa,Ana Deudora");
  });

  await test.step("la deudora ve el detalle de su préstamo", async (): Promise<void> => {
    await debtor.goto("/deudor");
    await shoot(debtor, "deudor-saldos-movil");
    await debtor.getByRole("link", { name: /Préstamo de la moto/ }).click();
    await expect(debtor.getByText("0 de 4 cuotas pagadas")).toBeVisible();
    await shoot(debtor, "deudor-prestamo-movil");
  });

  const guest: Page = await newPage(browser);
  let link: string = "";

  async function openLinkDialog(): Promise<void> {
    await creditor.goto("/acreedor/cuentas");
    await creditor.getByRole("link", { name: /Cena de fin de año/ }).click();
    await creditor.getByRole("button", { name: "Enlace de Ana Deudora" }).click();
  }

  await test.step("con el enlace y sin sesión se envía un comprobante", async (): Promise<void> => {
    await openLinkDialog();
    link = await creditor.getByLabel("Enlace del deudor").inputValue();
    await shoot(creditor, "compartir-enlace-movil");

    const response: Response | null = await guest.goto(link);
    expect(response?.headers()).toMatchObject({
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex, nofollow",
    });
    expect(response?.headers()["cache-control"]).toContain("no-store");
    await expect(guest.getByRole("heading", { name: "Cena de fin de año" })).toBeVisible();
    // Sin manifest, la pantalla de inicio guarda este enlace y no la portada.
    await expect(guest.locator('link[rel="manifest"]')).toHaveCount(0);
    await guest.getByRole("button", { name: "Registrar un depósito" }).click();
    const dialog: Locator = guest.getByRole("dialog");
    await dialog.getByLabel("Foto, captura o PDF").setInputFiles({
      name: "captura.png",
      mimeType: "image/png",
      buffer: await guest.screenshot(),
    });
    await dialog.getByLabel("Monto").fill("25");
    await dialog.getByRole("button", { name: "Enviar depósito" }).click();
    await expect(dialog).toBeHidden();
    await expect(guest.getByText("Pendiente", { exact: true })).toBeVisible();
    await shoot(guest, "enlace-movil");
    await guest.getByRole("button", { name: "Ver comprobante" }).first().click();
    const image: Locator = guest.getByRole("img", { name: "Comprobante del depósito" });
    await expect
      .poll((): Promise<number> => image.evaluate((node: Element): number => (node as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  });

  await test.step("al cambiar el enlace, el anterior deja de servir", async (): Promise<void> => {
    await creditor.getByRole("button", { name: "Cambiar enlace" }).click();
    await creditor.getByRole("alertdialog").getByRole("button", { name: "Cambiar" }).click();
    await expect(creditor.getByLabel("Enlace del deudor")).not.toHaveValue(link);
    await guest.reload();
    await expect(guest.getByText("Este enlace ya no sirve")).toBeVisible();
    link = await creditor.getByLabel("Enlace del deudor").inputValue();
    await guest.goto(link);
    await expect(guest.getByRole("heading", { name: "Cena de fin de año" })).toBeVisible();

    await creditor.getByRole("button", { name: "Desactivar" }).click();
    await creditor.getByRole("alertdialog").getByRole("button", { name: "Desactivar" }).click();
    await expect(creditor.getByRole("button", { name: "Activar enlace" })).toBeVisible();
    await guest.reload();
    await expect(guest.getByText("Este enlace ya no sirve")).toBeVisible();
  });

  expect(cspViolations).toEqual([]);
});
