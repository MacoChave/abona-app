import { expect, test, type Page } from "@playwright/test";

test("las páginas que pide Google se abren sin iniciar sesión", async ({ page }: { page: Page }): Promise<void> => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Qué es Abona" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Cuentas en común/ })).toBeVisible();
  for (const [link, title] of [
    ["Privacidad", "Política de privacidad"],
    ["Términos", "Términos del servicio"],
  ] as const) {
    await page.getByRole("link", { name: link, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole("link", { name: "contacto@example.com" })).toBeVisible();
    const directory: string | undefined = process.env.SCREENSHOTS_DIR;
    if (directory) await page.screenshot({ path: `${directory}/${link.toLowerCase()}-movil.png`, fullPage: true });
  }
});
