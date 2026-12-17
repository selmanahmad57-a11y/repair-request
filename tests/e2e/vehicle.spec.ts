import AxeBuilder from "@axe-core/playwright";
import { sql } from "./support";
import { expect, test, type Page } from "./test";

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

    // Véhicule choisi : la sélection se modifie dans « Modifier le véhicule », replié.
    await page.getByTestId("vehicle-change").getByText("Modifier le véhicule").click();
    await choose(page, "Version (facultatif)", /1\s?461 cm³/);
    await page.getByRole("button", { name: "Mettre à jour le véhicule" }).click();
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

  test("véhicule choisi : un seul bouton « Continuer », « Modifier » replié, titres dans l'ordre", async ({ page }) => {
    await page.goto("/fr/vehicle?q=clio%204%20diesel");
    await page.locator(".vehicle-search__result").first().click();
    await expect(page.getByRole("status").getByRole("listitem")).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);

    await expect(page.getByRole("button", { name: /Continuer/ })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Continuer ma demande" })).toBeVisible();
    // « Modifier le véhicule » replié : la sélection pas à pas n'est pas affichée.
    const change = page.getByTestId("vehicle-change");
    await expect(change).not.toHaveAttribute("open");
    await expect(page.getByLabel("Marque", { exact: true })).toBeHidden();
    await change.getByText("Modifier le véhicule").click();
    await expect(page.getByLabel("Marque", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Continuer/ })).toHaveCount(1);

    // Un seul h1, aucun niveau de titre sauté.
    const levels = await page.locator("main :is(h1, h2, h3, h4, h5, h6)").evaluateAll((nodes) => nodes.map((node) => Number(node.tagName[1])));
    expect(levels[0]).toBe(1);
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    for (let i = 1; i < levels.length; i += 1) expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
  });

  test("cylindrée et puissance : bornes des paramètres, valeur hors bornes signalée et non transmise", async ({ page }) => {
    const range = async (key: string) =>
      (await sql().query("select value from settings where key = $1 and country_code is null", [key]))[0]?.value as { min: number; max: number };
    const displacement = await range("vehicle.displacement_cc_range");
    const power = await range("vehicle.power_hp_range");

    await page.goto("/fr/vehicle?q=clio%204%20diesel");
    await page.locator(".vehicle-search__result").first().click();
    await page.getByTestId("vehicle-change").getByText("Modifier le véhicule").click();
    const cc = page.getByLabel("Cylindrée en cm³ (facultatif)");
    const hp = page.getByLabel("Puissance en ch (facultatif)");
    await expect(cc).toHaveAttribute("min", String(displacement.min));
    await expect(cc).toHaveAttribute("max", String(displacement.max));
    await expect(hp).toHaveAttribute("min", String(power.min));
    await expect(hp).toHaveAttribute("max", String(power.max));

    // Hors bornes (contrôle du navigateur contourné, comme un formulaire modifié) : erreur, « Modifier » ouvert.
    const url = new URL(page.url());
    url.searchParams.set("displacementCc", String(displacement.max + 1));
    url.searchParams.set("powerHp", String(power.min));
    await page.goto(url.toString());
    await expect(page.getByTestId("vehicle-change")).toHaveAttribute("open");
    await expect(page.getByLabel("Cylindrée en cm³ (facultatif)")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("alert").filter({ hasText: "Indiquez une cylindrée entre" })).toBeVisible();
    await expect(page.getByLabel("Puissance en ch (facultatif)")).not.toHaveAttribute("aria-invalid");
    // La valeur hors bornes n'est pas transmise à la création de la demande ; la valeur correcte l'est.
    await expect(page.locator("form input[type=hidden][name=displacementCc]")).toHaveCount(0);
    await expect(page.locator("form input[type=hidden][name=powerHp]")).toHaveValue(String(power.min));
  });

  test("plaque : exemple au format du pays (fiche du pays), dans l'aide et le champ", async ({ page }) => {
    const [country] = await sql().query(
      "select c.plate_example from countries c join settings s on s.key = 'platform.default_country' and s.value #>> '{}' = c.code",
    );
    const example = country?.plate_example as string;
    expect(example).toBeTruthy();
    await page.goto("/fr/vehicle?q=clio%204%20diesel");
    await page.locator(".vehicle-search__result").first().click();
    const plate = page.getByLabel("Plaque d'immatriculation (facultatif)");
    await expect(plate).toHaveAttribute("placeholder", example);
    await expect(page.locator("#plate-hint")).toContainText(`Format : ${example}.`);
  });

  test("changer de langue conserve le véhicule choisi", async ({ page }) => {
    await page.goto("/fr/vehicle?q=clio%204%20diesel");
    await page.locator(".vehicle-search__result").first().click();
    await expect(page.getByRole("status").getByRole("listitem")).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);
    await page.getByRole("link", { name: "English" }).click();
    await expect(page).toHaveURL(/\/en\/vehicle\?.*make=/);
    await expect(page.getByRole("status").getByRole("listitem")).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);
  });
});
