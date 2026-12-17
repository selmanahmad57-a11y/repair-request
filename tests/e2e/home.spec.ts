import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./test";
import { locales } from "../../i18n/locales.generated";
import { readSeedData } from "../../scripts/seed/data";

const directions = new Map(readSeedData().languages.map((l) => [l.code, l.direction]));

for (const locale of locales) {
  test(`accueil en « ${locale} » : langue, sens d'écriture et accessibilité`, async ({ page }) => {
    await page.goto(`/${locale}`);
    const html = page.locator("html");
    await expect(html).toHaveAttribute("lang", locale);
    await expect(html).toHaveAttribute("dir", directions.get(locale) ?? "ltr");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations).toEqual([]);
  });
}

test("l'arabe s'affiche de droite à gauche", async ({ page }) => {
  await page.goto("/ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("la langue du navigateur est détectée", async ({ browser }) => {
  const context = await browser.newContext({ locale: "ar", extraHTTPHeaders: { "Accept-Language": "ar" } });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page).toHaveURL(/\/ar$/);
  await context.close();
});

test("le sélecteur de langue garde la page et change la langue", async ({ page }) => {
  await page.goto("/fr");
  await page.getByTestId("language-menu").click();
  await page.getByRole("navigation").getByRole("link", { name: "العربية" }).click();
  await expect(page).toHaveURL(/\/ar$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("le lien d'évitement est le premier élément au clavier", async ({ page }) => {
  await page.goto("/fr");
  await page.keyboard.press("Tab");
  const skip = page.locator(".skip-link");
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
});

test("une URL inconnue affiche la page 404 traduite", async ({ page }) => {
  const response = await page.goto("/pt/nao-existe");
  expect(response?.status()).toBe(404);
  await expect(page.locator("html")).toHaveAttribute("lang", "pt");
});
