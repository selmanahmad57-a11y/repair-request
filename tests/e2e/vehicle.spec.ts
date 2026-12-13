import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Choisit l'option dont le libellé commence par le texte donné (les libellés de génération portent les années). */
async function choose(page: Page, field: string, label: string | RegExp) {
  const select = page.getByLabel(field, { exact: true });
  const option = select.locator("option", { hasText: label }).first();
  await select.selectOption(await option.getAttribute("value") ?? "");
}

test.describe("F1 — identification du véhicule", () => {
  test("Renault › Clio › Clio IV › Diesel (fr)", async ({ page }) => {
    await page.goto("/fr");
    await page.getByRole("link", { name: "Commencer ma demande" }).click();
    await expect(page).toHaveURL(/\/fr\/vehicle$/);

    await choose(page, "Marque", "Renault");
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await choose(page, "Modèle", /^Clio$/);
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await choose(page, "Génération", /^Clio IV/);
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await page.getByRole("radio", { name: "Diesel" }).check();
    await page.getByRole("button", { name: "Continuer", exact: true }).click();

    const summary = page.getByRole("status");
    await expect(summary.getByRole("listitem")).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations).toEqual([]);
  });

  test("version ADEME facultative : Clio V diesel", async ({ page }) => {
    await page.goto("/fr/vehicle");
    await choose(page, "Marque", "Renault");
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await choose(page, "Modèle", /^Clio$/);
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await choose(page, "Génération", /^Clio V \(/);
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await page.getByRole("radio", { name: "Diesel" }).check();
    await page.getByRole("button", { name: "Continuer", exact: true }).click();

    await choose(page, "Version (facultatif)", /1\s?461 cm³/);
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await expect(page.getByRole("status").getByRole("listitem")).toHaveCount(5);
  });

  test("génération inconnue et parcours en arabe (RTL)", async ({ page }) => {
    await page.goto("/ar/vehicle");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await choose(page, "العلامة التجارية", "Peugeot");
    await page.getByRole("button", { name: "متابعة", exact: true }).click();
    await choose(page, "الطراز", /^208$/);
    await page.getByRole("button", { name: "متابعة", exact: true }).click();
    await choose(page, "الجيل", "لا أعرف");
    await page.getByRole("button", { name: "متابعة", exact: true }).click();
    await page.getByRole("radio", { name: "كهربائي" }).check();
    await page.getByRole("button", { name: "متابعة", exact: true }).click();
    await expect(page.getByRole("status").getByRole("listitem")).toHaveText(["Peugeot", "208", "كهربائي"]);

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations).toEqual([]);
  });

  test("les sources des données et leurs licences sont mentionnées", async ({ page }) => {
    await page.goto("/fr/vehicle");
    const sources = page.getByRole("region", { name: "Sources des données véhicules" });
    await expect(sources.getByRole("link", { name: "Wikidata" })).toBeVisible();
    await expect(sources.getByRole("link", { name: "ADEME — Car Labelling" })).toBeVisible();
    await expect(sources).toContainText("Licence Ouverte v2.0");
  });

  test("l'énergie déjà connue est conservée pendant le choix de la génération", async ({ page, request }) => {
    const response = await request.get(`/api/vehicles/search?${new URLSearchParams({ q: "renault clio diesel" })}`);
    const { suggestions } = (await response.json()) as {
      suggestions: { makeId: number; modelId: number; modelName: string; generationId: number | null }[];
    };
    const clio = suggestions.find((s) => s.modelName === "Clio" && s.generationId === null);
    expect(clio).toBeDefined();

    // Marque, modèle et énergie connus, génération pas encore choisie.
    await page.goto(`/fr/vehicle?make=${clio?.makeId}&model=${clio?.modelId}&energy=diesel`);
    await expect(page.getByRole("radio", { name: "Diesel" })).toHaveCount(0);
    await choose(page, "Génération", /^Clio IV/);
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await expect(page.getByRole("status").getByRole("listitem")).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);
  });

  test("une valeur incohérente dans l'URL est ignorée", async ({ page }) => {
    const response = await page.goto("/fr/vehicle?make=999999&model=abc&energy=kerosene");
    expect(response?.status()).toBe(200);
    await expect(page.getByLabel("Modèle", { exact: true })).toHaveCount(0);
  });
});
