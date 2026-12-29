import {
  expect,
  test,
  type APIResponse,
  type Browser,
  type ConsoleMessage,
  type Locator,
  type Page,
  type Request,
  type Route,
} from "@playwright/test";

const PASSWORD: string = "una-clave-para-pruebas";
/** Tiempo que el OCR tarda en cada archivo cuando la prueba quiere ver el estado "Leyendo". */
const SLOW_OCR_MS: number = 1_500;
const READING: string = "Leyendo el comprobante…";
const READ_DONE: string = "Revisa los datos leídos";
const READ_HINT: string = "Leído del comprobante";
const FILE_LABEL: string = "Foto, captura o PDF";

/**
 * Comprobantes inventados con el texto que devuelve el OCR de cada banco. Los dibuja el navegador
 * en un canvas; el lector de la aplicación los lee con Tesseract de verdad.
 */
interface Receipt {
  readonly accent: string;
  readonly lines: readonly string[];
}

const BANRURAL: Receipt = {
  accent: "#0b7a3b",
  lines: [
    "BANRURAL",
    "Cuenta origen:",
    "GTQ e1234",
    "Cuenta destino:",
    "Terceros e Monetaria",
    "Monto a transferir",
    "Q1,000.00",
    "Comentario",
    "regalo",
    "16/12/2026 01:50 pm. H Ref: 123456789",
  ],
};

const PROMERICA: Receipt = {
  accent: "#d71920",
  lines: [
    "Envío realizado con éxito",
    "O",
    "Banco Promerica 4",
    "Titular",
    "Servicio Transferencia Interbancaria",
    "Beneficiario",
    "Banco Banco de Desarrollo Rural",
    "Monto Q 30.00",
    "Monto Total Q 30.00",
    "Numero Comprobante 12345678",
    "Fecha 25/11/2026 06:34 PM",
  ],
};

const BAC: Receipt = {
  accent: "#0a4ea2",
  lines: [
    "2 BAC",
    "Notificación de transferencia",
    "ACH Guatemala",
    "Hola,",
    "Fecha 15 julio 2026",
    "Monto Q100.00",
    "Detalle Quiniela",
    "Referencia 900000001",
  ],
};

/** Dibuja el comprobante en un canvas del navegador y regresa su PNG. */
async function receiptPng(page: Page, receipt: Receipt): Promise<Buffer> {
  const base64: string = await page.evaluate(
    ({ accent, lines }: { accent: string; lines: readonly string[] }): string => {
      const LINE_HEIGHT: number = 58;
      const TOP: number = 120;
      const canvas: HTMLCanvasElement = document.createElement("canvas");
      canvas.width = 1000;
      canvas.height = TOP + lines.length * LINE_HEIGHT + 60;
      const context: CanvasRenderingContext2D = canvas.getContext("2d")!;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = accent;
      context.fillRect(0, 0, canvas.width, 14);
      context.fillStyle = "#111111";
      context.font = "34px Arial, 'Liberation Sans', 'DejaVu Sans', sans-serif";
      context.textBaseline = "top";
      lines.forEach((line: string, index: number): void => {
        context.fillText(line, 60, TOP + index * LINE_HEIGHT);
      });
      return canvas.toDataURL("image/png").split(",")[1] ?? "";
    },
    receipt,
  );
  return Buffer.from(base64, "base64");
}

/** Hace de Google: acepta el permiso y regresa con el mismo `state`. */
async function acceptGoogleConsent(page: Page): Promise<void> {
  await page.route("**/api/drive/connect", async (route: Route): Promise<void> => {
    const response: APIResponse = await route.fetch({ maxRedirects: 0 });
    const consent: URL = new URL(response.headers().location ?? "");
    expect(consent.hostname).toBe("accounts.google.com");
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

/** Hace de Google Picker: un botón para elegir la carpeta y otro para cerrar. */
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

/** Lo que la política de contenido bloqueó en cualquiera de las páginas. */
const cspViolations: string[] = [];

/** Peticiones a otros sitios que hizo una página del deudor o del enlace. */
const outsideRequests: string[] = [];

/** Página sin service worker, que registra violaciones de CSP y peticiones externas. */
async function newPage(browser: Browser, watchOutside: boolean = false): Promise<Page> {
  const page: Page = await (await browser.newContext({ serviceWorkers: "block" })).newPage();
  page.on("console", (message: ConsoleMessage): void => {
    if (message.text().includes("Content Security Policy")) cspViolations.push(message.text());
  });
  if (watchOutside) {
    const own: string = "localhost";
    page.on("request", (request: Request): void => {
      const host: string = new URL(request.url()).hostname;
      if (host !== own) outsideRequests.push(`${request.method()} ${request.url()}`);
    });
  }
  return page;
}

/** Hace más lenta la lectura, para ver el estado "Leyendo" con calma. */
async function slowOcr(page: Page, milliseconds: number): Promise<void> {
  await page.route("**/ocr/**", async (route: Route): Promise<void> => {
    await new Promise((resolve: (value: void) => void): void => {
      setTimeout(resolve, milliseconds);
    });
    await route.continue();
  });
}

/** El OCR no carga nunca: el lector falla y el formulario debe seguir igual. */
async function blockOcr(page: Page): Promise<void> {
  await page.route("**/ocr/**", (route: Route): Promise<void> => route.abort());
}

/** Fecha de hoy en Guatemala, en formato de campo de fecha. */
function todayInGuatemala(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guatemala" }).format(new Date());
}

/**
 * Una acreedora, una deudora y una cuenta con carpeta para todas las pruebas de este archivo. Cada
 * registro de cuenta o de contraseña cuenta para el límite de Better Auth (5 por minuto), así que
 * no conviene crear uno por prueba.
 */
test.describe.configure({ mode: "serial" });
let creditor: Page;
let debtor: Page;
let accountUrl: string;

test.beforeAll(async ({ browser }: { browser: Browser }): Promise<void> => {
  creditor = await newPage(browser, false);
  await creditor.goto("/registro");
  await creditor.getByLabel("Nombre", { exact: true }).fill("Carlos Acreedor");
  await creditor.getByLabel("Usuario").fill("carlosrecibos");
  await creditor.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await creditor.getByLabel("Repite la contraseña").fill(PASSWORD);
  await creditor.getByRole("button", { name: "Crear cuenta" }).click();
  await creditor.waitForURL("**/acreedor");

  await acceptGoogleConsent(creditor);
  await creditor.goto("/acreedor/drive");
  await creditor.getByRole("link", { name: "Conectar Google Drive" }).click();
  await expect(creditor.getByText("acreedor@example.com")).toBeVisible();

  debtor = await newPage(browser, true);
  await creditor.goto("/acreedor/deudores/nuevo");
  await creditor.getByLabel("Nombre", { exact: true }).fill("Ana Recibos");
  await creditor.getByLabel("Usuario").fill("anarecibos");
  await creditor.getByRole("button", { name: /agregar|crear/i }).click();
  const access: string = await creditor.getByLabel("Enlace de acceso").inputValue();
  await debtor.goto(access);
  await debtor.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await debtor.getByLabel("Repite la contraseña").fill(PASSWORD);
  await debtor.getByRole("button", { name: "Guardar y entrar" }).click();
  await debtor.waitForURL("**/deudor");

  await creditor.goto("/acreedor/cuentas/nueva");
  await creditor.getByLabel(/nombre/i).first().fill("Cena recibos");
  await creditor.getByLabel("Ana Recibos").check();
  await creditor.getByRole("textbox", { name: /total/i }).fill("100");
  await creditor.getByRole("button", { name: "Crear cuenta" }).click();
  await creditor.waitForURL(/\/acreedor\/cuentas\/[a-f\d]{24}$/);
  accountUrl = creditor.url();

  await fakePicker(creditor);
  await creditor.getByLabel("Enlace de la carpeta").fill("https://drive.google.com/drive/folders/carpeta-recibos?usp=sharing");
  await creditor.getByRole("button", { name: "Guardar carpeta" }).click();
  await creditor.getByRole("button", { name: "Google: elegir" }).click();
  await expect(creditor.getByRole("link", { name: "Abrir en Drive" })).toBeVisible();
});

test.afterAll(async (): Promise<void> => {
  await creditor.context().close();
  await debtor.context().close();
});

test("la deudora llena los datos leídos, sin pisar lo que escribió", async (): Promise<void> => {
  outsideRequests.length = 0;
  await debtor.unrouteAll();
  await slowOcr(debtor, SLOW_OCR_MS);
  await debtor.goto("/deudor/depositar");
  const picture: Locator = debtor.getByLabel(FILE_LABEL);
  const amount: Locator = debtor.getByLabel("Monto", { exact: true });
  const paidAt: Locator = debtor.getByLabel("Fecha del depósito");
  const bank: Locator = debtor.getByLabel("Banco (opcional)");
  const reference: Locator = debtor.getByLabel("Número de referencia (opcional)");

  await test.step("Banrural: muestra que lee y luego llena monto, fecha, banco y referencia", async (): Promise<void> => {
    await picture.setInputFiles({ name: "banrural.png", mimeType: "image/png", buffer: await receiptPng(debtor, BANRURAL) });
    await expect(debtor.getByText(READING)).toBeVisible();
    await expect(debtor.getByText(READ_DONE)).toBeVisible({ timeout: 45_000 });
    await expect(amount).toHaveValue("1000.00");
    await expect(paidAt).toHaveValue("2026-12-16");
    await expect(bank).toHaveValue("Banrural");
    await expect(reference).toHaveValue("123456789");
    await expect(debtor.getByText(READ_HINT)).toHaveCount(4);
  });

  await test.step("la persona escribe el monto; Promerica no lo reemplaza y sí llena lo demás", async (): Promise<void> => {
    await amount.fill("50");
    await picture.setInputFiles({ name: "promerica.png", mimeType: "image/png", buffer: await receiptPng(debtor, PROMERICA) });
    await expect(debtor.getByText(READ_DONE)).toBeVisible({ timeout: 45_000 });
    await expect(amount).toHaveValue("50");
    await expect(paidAt).toHaveValue("2026-11-25");
    await expect(bank).toHaveValue("Banco Promerica");
    await expect(reference).toHaveValue("12345678");
    // El monto que escribió ella ya no lleva la marca de dato leído.
    await expect(debtor.getByText(READ_HINT)).toHaveCount(3);
  });

  await test.step("BAC cambia los datos leídos, pero no el monto escrito", async (): Promise<void> => {
    await picture.setInputFiles({ name: "bac.png", mimeType: "image/png", buffer: await receiptPng(debtor, BAC) });
    await expect(debtor.getByText(READ_DONE)).toBeVisible({ timeout: 45_000 });
    await expect(amount).toHaveValue("50");
    await expect(paidAt).toHaveValue("2026-07-15");
    await expect(bank).toHaveValue("BAC Credomatic");
    await expect(reference).toHaveValue("900000001");
  });

  await test.step("quitar la imagen descarta lo leído y deja lo que escribió", async (): Promise<void> => {
    await picture.setInputFiles([]);
    await expect(debtor.getByText(READ_DONE)).toBeHidden();
    await expect(debtor.getByText(READ_HINT)).toHaveCount(0);
    await expect(bank).toHaveValue("");
    await expect(reference).toHaveValue("");
    await expect(paidAt).toHaveValue(todayInGuatemala());
    await expect(amount).toHaveValue("50");
  });

  await test.step("nada se envía solo: la lectura no hace peticiones de guardado", async (): Promise<void> => {
    const sent: string[] = [];
    const watch = (request: Request): void => {
      if (request.method() === "POST") sent.push(request.url());
    };
    debtor.on("request", watch);
    await picture.setInputFiles({ name: "bac.png", mimeType: "image/png", buffer: await receiptPng(debtor, BAC) });
    await expect(debtor.getByText(READ_DONE)).toBeVisible({ timeout: 45_000 });
    debtor.off("request", watch);
    await expect(debtor).toHaveURL(/\/deudor\/depositar$/);
    expect(sent).toEqual([]);
  });

  await test.step("el depósito se envía con los datos leídos y los escritos", async (): Promise<void> => {
    await debtor.getByRole("button", { name: "Enviar depósito" }).click();
    await expect(debtor).toHaveURL(/\/deudor$/);
    await expect(debtor.getByText("Pendiente", { exact: true }).first()).toBeVisible();
  });

  expect(outsideRequests).toEqual([]);
  expect(cspViolations).toEqual([]);
});

test("un PDF no se lee; si el lector no carga, el formulario funciona igual", async (): Promise<void> => {
  await debtor.unrouteAll();
  const ocrRequests: string[] = [];
  const watch = (request: Request): void => {
    if (request.url().includes("/ocr/")) ocrRequests.push(request.url());
  };
  debtor.on("request", watch);
  await debtor.goto("/deudor/depositar");
  const picture: Locator = debtor.getByLabel(FILE_LABEL);

  await test.step("un PDF no se lee y no pide el lector", async (): Promise<void> => {
    await picture.setInputFiles({
      name: "estado.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n% comprobante inventado\n%%EOF\n", "latin1"),
    });
    // Negativo: se da un margen para que un lector que arrancara aparezca.
    await debtor.waitForTimeout(2_000);
    await expect(debtor.getByText(READING)).toBeHidden();
    await expect(debtor.getByText(READ_HINT)).toHaveCount(0);
    expect(ocrRequests).toEqual([]);
    await expect(debtor.getByLabel("Monto", { exact: true })).toHaveValue("");
  });

  await test.step("una imagen sí se lee, y el lector empieza solo entonces", async (): Promise<void> => {
    await picture.setInputFiles({ name: "bac.png", mimeType: "image/png", buffer: await receiptPng(debtor, BAC) });
    await expect(debtor.getByText(READ_DONE)).toBeVisible({ timeout: 45_000 });
    expect(ocrRequests.length).toBeGreaterThan(0);
    await expect(debtor.getByLabel("Monto", { exact: true })).toHaveValue("100.00");
  });

  debtor.off("request", watch);
  expect(cspViolations).toEqual([]);
});

test("si /ocr/ está bloqueado, la captura se envía igual a mano", async (): Promise<void> => {
  await debtor.unrouteAll();
  await blockOcr(debtor);
  await debtor.goto("/deudor/depositar");

  // Otra imagen que las demás pruebas: el depósito repetido se detecta por el hash del archivo.
  await debtor.getByLabel(FILE_LABEL).setInputFiles({
    name: "banrural-bloqueado.png",
    mimeType: "image/png",
    buffer: await receiptPng(debtor, BANRURAL),
  });
  // Al fallar, el mensaje de lectura desaparece y no llena nada.
  await expect(debtor.getByText(READING)).toBeHidden({ timeout: 45_000 });
  await expect(debtor.getByText(READ_DONE)).toBeHidden();
  await expect(debtor.getByLabel("Monto", { exact: true })).toHaveValue("");

  await debtor.getByLabel("Monto", { exact: true }).fill("40");
  await debtor.getByLabel("Banco (opcional)").fill("Banrural");
  await debtor.getByLabel("Número de referencia (opcional)").fill("778899");
  await debtor.getByRole("button", { name: "Enviar depósito" }).click();
  await expect(debtor).toHaveURL(/\/deudor$/);
  await expect(debtor.getByText("Pendiente", { exact: true }).first()).toBeVisible();

  expect(cspViolations).toEqual([]);
});

test("si el lector se atasca, a los 30 segundos el formulario sigue sin él", async (): Promise<void> => {
  await debtor.unrouteAll();
  // El OCR nunca responde. El lector tiene que rendirse solo y dejar el formulario usable.
  await debtor.route("**/ocr/**", (): void => undefined);
  await debtor.goto("/deudor/depositar");

  // Otra imagen que las demás pruebas: el depósito repetido se detecta por el hash del archivo.
  const stuck: Receipt = { ...BANRURAL, lines: BANRURAL.lines.map((line: string): string => (line === "Q1,000.00" ? "Q2,500.00" : line)) };
  await debtor.getByLabel(FILE_LABEL).setInputFiles({
    name: "banrural-atascado.png",
    mimeType: "image/png",
    buffer: await receiptPng(debtor, stuck),
  });
  await expect(debtor.getByText(READING)).toBeVisible();
  await expect(debtor.getByText(READING)).toBeHidden({ timeout: 45_000 });
  await expect(debtor.getByText(READ_DONE)).toBeHidden();
  await expect(debtor.getByLabel("Monto", { exact: true })).toHaveValue("");

  await debtor.getByLabel("Monto", { exact: true }).fill("40");
  await debtor.getByLabel("Banco (opcional)").fill("Banrural");
  await debtor.getByLabel("Número de referencia (opcional)").fill("556677");
  await debtor.getByRole("button", { name: "Enviar depósito" }).click();
  await expect(debtor).toHaveURL(/\/deudor$/);
  await expect(debtor.getByText("Pendiente", { exact: true }).first()).toBeVisible();

  expect(cspViolations).toEqual([]);
});

test("la acreedora lee el comprobante al registrar un depósito en la cuenta", async (): Promise<void> => {
  await creditor.goto(accountUrl);
  await creditor.getByRole("button", { name: "Registrar depósito" }).click();
  const dialog: Locator = creditor.getByRole("dialog");
  await dialog.getByLabel(FILE_LABEL).setInputFiles({
    name: "banrural.png",
    mimeType: "image/png",
    buffer: await receiptPng(creditor, BANRURAL),
  });
  await expect(dialog.getByText(READ_DONE)).toBeVisible({ timeout: 45_000 });
  await expect(dialog.getByLabel("Monto", { exact: true })).toHaveValue("1000.00");
  await expect(dialog.getByLabel("Banco (opcional)")).toHaveValue("Banrural");
  await expect(dialog.getByLabel("Número de referencia (opcional)")).toHaveValue("123456789");
  await expect(dialog.getByText(READ_HINT)).toHaveCount(4);
  expect(cspViolations).toEqual([]);
});

test("el enlace del deudor lee el comprobante; cambiarlo o desactivarlo lo deja de servir", async ({ browser }: { browser: Browser }): Promise<void> => {
  outsideRequests.length = 0;

  /** Abre el diálogo del enlace de la deudora, copia el enlace y lo cierra. */
  async function currentLink(): Promise<string> {
    await creditor.goto(accountUrl);
    await creditor.getByRole("button", { name: "Enlace de Ana Recibos" }).click();
    const link: string = await creditor.getByLabel("Enlace del deudor").inputValue();
    await creditor.keyboard.press("Escape");
    return link;
  }

  const first: string = await currentLink();
  const visitor: Page = await newPage(browser, true);

  await test.step("sin sesión, el enlace lee el comprobante y envía el depósito", async (): Promise<void> => {
    await visitor.goto(first);
    await visitor.getByRole("button", { name: "Registrar un depósito" }).click();
    const dialog: Locator = visitor.getByRole("dialog");
    await dialog.getByLabel(FILE_LABEL).setInputFiles({
      name: "promerica.png",
      mimeType: "image/png",
      buffer: await receiptPng(visitor, PROMERICA),
    });
    await expect(dialog.getByText(READ_DONE)).toBeVisible({ timeout: 45_000 });
    await expect(dialog.getByLabel("Monto", { exact: true })).toHaveValue("30.00");
    await expect(dialog.getByLabel("Banco (opcional)")).toHaveValue("Banco Promerica");
    await expect(dialog.getByLabel("Fecha del depósito")).toHaveValue("2026-11-25");
    await expect(dialog.getByLabel("Número de referencia (opcional)")).toHaveValue("12345678");
    await expect(dialog.getByText(READ_HINT)).toHaveCount(4);

    await dialog.getByRole("button", { name: "Enviar depósito" }).click();
    await expect(visitor.getByText("Depósito enviado. Queda pendiente de revisión.")).toBeVisible();
  });

  await test.step("cambiar el enlace deja sin servicio el anterior", async (): Promise<void> => {
    await creditor.goto(accountUrl);
    await creditor.getByRole("button", { name: "Enlace de Ana Recibos" }).click();
    await creditor.getByRole("button", { name: "Cambiar enlace" }).click();
    await creditor.getByRole("alertdialog").getByRole("button", { name: "Cambiar", exact: true }).click();
    await expect(creditor.locator("[data-sonner-toast]").getByText("Enlace nuevo listo para compartir")).toBeVisible();

    await visitor.goto(first);
    await expect(visitor.getByText("Este enlace ya no sirve")).toBeVisible();
  });

  await test.step("desactivar el enlace nuevo también lo deja sin servicio", async (): Promise<void> => {
    const second: string = await currentLink();
    expect(second).not.toBe(first);
    await creditor.goto(accountUrl);
    await creditor.getByRole("button", { name: "Enlace de Ana Recibos" }).click();
    await creditor.getByRole("button", { name: "Desactivar" }).click();
    await creditor.getByRole("alertdialog").getByRole("button", { name: "Desactivar", exact: true }).click();
    await expect(creditor.locator("[data-sonner-toast]").getByText("Enlace desactivado")).toBeVisible();

    await visitor.goto(second);
    await expect(visitor.getByText("Este enlace ya no sirve")).toBeVisible();
  });

  expect(outsideRequests).toEqual([]);
  expect(cspViolations).toEqual([]);
  await visitor.context().close();
});
