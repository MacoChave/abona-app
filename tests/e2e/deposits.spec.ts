import { expect, test, type APIResponse, type Browser, type Locator, type Page, type Route } from "@playwright/test";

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
  if (directory) await page.screenshot({ path: `${directory}/${name}.png`, fullPage: true });
}

async function newPage(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

test("depósito con comprobante: del envío a la aprobación", async ({ browser }: { browser: Browser }): Promise<void> => {
  const creditor: Page = await newPage(browser);
  const debtor: Page = await newPage(browser);

  await test.step("el acreedor se registra y conecta su Drive", async (): Promise<void> => {
    await creditor.goto("/registro");
    await creditor.getByLabel("Nombre", { exact: true }).fill("Carlos Acreedor");
    await creditor.getByLabel("Usuario").fill("carlos");
    await creditor.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
    await creditor.getByLabel("Repite la contraseña").fill(PASSWORD);
    await creditor.getByRole("button", { name: "Crear cuenta" }).click();
    await creditor.waitForURL("**/acreedor/cuentas");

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
    await debtor.goto("/deudor");
    await debtor.getByRole("link", { name: /Cena de fin de año/ }).click();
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
});
