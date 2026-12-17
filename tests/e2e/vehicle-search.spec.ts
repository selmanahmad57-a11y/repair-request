import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./test";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

interface Suggestion {
  makeName: string;
  modelName: string;
  generationName: string | null;
  energy: string | null;
}

test.describe("F1 — recherche du véhicule", () => {
  test("« clio 4 diesel » propose la Clio IV en diesel et pré-remplit la sélection", async ({ page }) => {
    await page.goto("/fr/vehicle");
    await page.getByRole("searchbox", { name: "Modèle, génération, énergie" }).fill("clio 4 diesel");
    const first = page.locator(".vehicle-search__result").first();
    await expect(first).toContainText("Renault Clio Clio IV");
    await expect(first).toContainText("Diesel");
    await expect(page.locator(".vehicle-search__status")).toContainText("trouvé");

    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);

    await first.click();
    await expect(page.getByTestId("vehicle-selection").getByRole("listitem")).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);
  });

  test("après une suggestion, la sélection pas à pas reprend les valeurs choisies", async ({ page }) => {
    await page.goto("/fr/vehicle");
    await page.getByRole("searchbox").fill("clio 4 diesel");
    await page.locator(".vehicle-search__result").first().click();
    await expect(page.getByTestId("vehicle-selection").getByRole("listitem")).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);
    // La sélection pas à pas est repliée sous « Changer de véhicule ».
    await page.getByTestId("vehicle-change").getByText("Changer de véhicule").click();
    await expect(page.getByRole("combobox", { name: "Marque", exact: true })).toHaveValue("Renault");
    await expect(page.getByRole("combobox", { name: "Modèle", exact: true })).toHaveValue("Clio");
    await expect(page.getByRole("radio", { name: "Diesel" })).toBeChecked();
  });

  test("fonctionne sans JavaScript (formulaire GET), accents compris", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/fr/vehicle");
    await page.getByRole("searchbox").fill("Mégane III essence");
    await page.getByRole("button", { name: "Rechercher" }).click();
    await expect(page).toHaveURL(/q=M%C3%A9gane\+III\+essence|q=Mégane/);
    const first = page.locator(".vehicle-search__result").first();
    await expect(first).toContainText("Renault Mégane Mégane III");
    await expect(first).toContainText("Essence");
    await context.close();
  });

  for (const [query, expected] of [
    ["clio 4 diesel", { makeName: "Renault", modelName: "Clio", generationName: "Clio IV", energy: "diesel" }],
    ["Clio IV dCi", { makeName: "Renault", modelName: "Clio", generationName: "Clio IV", energy: "diesel" }],
    ["renaut clio 4 disel", { makeName: "Renault", modelName: "Clio", generationName: "Clio IV", energy: "diesel" }],
    ["megane 3", { makeName: "Renault", modelName: "Mégane", generationName: "Mégane III", energy: null }],
    ["golf 7 tdi", { makeName: "Volkswagen", modelName: "Golf", generationName: "Golf VII", energy: "diesel" }],
    ["208 électrique", { makeName: "Peugeot", modelName: "208", energy: "electric" }],
  ] as const) {
    test(`API : « ${query} »`, async ({ request }) => {
      const response = await request.get(`/api/vehicles/search?${new URLSearchParams({ q: query })}`);
      expect(response.ok()).toBe(true);
      const { suggestions } = (await response.json()) as { suggestions: Suggestion[] };
      expect(suggestions[0]).toMatchObject(expected);
    });
  }

  test("aucun résultat : message et sélection pas à pas toujours disponible", async ({ page }) => {
    await page.goto("/fr/vehicle?q=zzqxw");
    await expect(page.locator(".vehicle-search__status")).toHaveText(/Aucun véhicule trouvé/);
    await expect(page.getByLabel("Marque", { exact: true })).toBeVisible();
  });

  test("en arabe (RTL) : énergie reconnue en arabe", async ({ page }) => {
    await page.goto(`/ar/vehicle?${new URLSearchParams({ q: "208 كهربائي" })}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const first = page.locator(".vehicle-search__result").first();
    await expect(first).toContainText("Peugeot 208");
    await expect(first).toContainText("كهربائي");
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });
});
