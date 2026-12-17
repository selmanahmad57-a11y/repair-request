import AxeBuilder from "@axe-core/playwright";
import { sql } from "./support";
import { expect, test, type Page } from "./test";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** Saisit quelques lettres dans un champ à suggestions (marque, modèle) et choisit la suggestion donnée. */
async function pick(page: Page, field: string, typed: string, option: string | RegExp) {
  const input = page.getByRole("combobox", { name: field, exact: true });
  await input.fill(typed);
  await page.locator(".combobox", { has: input }).getByRole("option", { name: option }).click();
}

/** Choisit l'option dont le libellé commence par le texte donné (les libellés de génération portent les années). */
async function choose(page: Page, field: string, label: string | RegExp) {
  const select = page.getByLabel(field, { exact: true });
  const option = select.locator("option", { hasText: label }).first();
  await select.selectOption((await option.getAttribute("value")) ?? "");
}

const selection = (page: Page) => page.getByTestId("vehicle-selection").getByRole("listitem");

test.describe("F1 — identification du véhicule", () => {
  test("Renault › Clio › Clio IV › Diesel (fr) : chaque choix s'applique, sans bouton", async ({ page }) => {
    await page.goto("/fr");
    await page.getByRole("link", { name: "Commencer ma demande" }).click();
    await expect(page).toHaveURL(/\/fr\/vehicle$/);
    await expect(page.getByTestId("step-progress")).toHaveText("Étape 1 sur 4 · Véhicule");

    await pick(page, "Marque", "renault", "Renault");
    // Le modèle apparaît et reçoit le focus.
    await expect(page.getByRole("combobox", { name: "Modèle", exact: true })).toBeFocused();
    await pick(page, "Modèle", "clio", /^Clio$/);
    await choose(page, "Génération", /^Clio IV/);
    await page.getByRole("radio", { name: "Diesel" }).check();

    await expect(selection(page)).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);
    await expect(page.getByRole("button", { name: /Mettre à jour/ })).toHaveCount(0);

    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });

  test("marque à saisie : sans accents requis, au clavier, nombre de suggestions annoncé", async ({ page }) => {
    await page.goto("/fr/vehicle");
    const make = page.getByRole("combobox", { name: "Marque", exact: true });
    await make.fill("citroen");
    await expect(make).toHaveAttribute("aria-expanded", "true");
    const options = page.getByRole("listbox", { name: "Suggestions : Marque" }).getByRole("option");
    await expect(options.first()).toHaveText("Citroën");
    await expect(page.locator(".combobox").first().getByRole("status")).toHaveText(/suggestion/);
    await make.press("ArrowDown");
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
    await expect(make).toHaveAttribute("aria-activedescendant", (await options.first().getAttribute("id"))!);
    await make.press("Enter");
    await expect(page.getByRole("combobox", { name: "Modèle", exact: true })).toBeFocused();
    await expect(make).toHaveValue("Citroën");
    await expect(page).toHaveURL(/make=\d+/);

    // Échap referme la liste sans rien choisir.
    const model = page.getByRole("combobox", { name: "Modèle", exact: true });
    await model.fill("c");
    await expect(model).toHaveAttribute("aria-expanded", "true");
    await model.press("Escape");
    await expect(model).toHaveAttribute("aria-expanded", "false");
  });

  test("sans JavaScript : marque et modèle tapés, le seul bouton fait avancer la sélection", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/fr/vehicle");
    await page.getByRole("combobox", { name: "Marque", exact: true }).fill("RENAULT");
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await expect(page.getByRole("combobox", { name: "Modèle", exact: true })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Marque", exact: true })).toHaveValue("Renault");
    await page.getByRole("combobox", { name: "Modèle", exact: true }).fill("megane");
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await choose(page, "Génération", /^Mégane III/);
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await page.getByRole("radio", { name: "Essence" }).check();
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    // Véhicule complet : type et plaque sont proposés avant de créer la demande.
    await expect(selection(page)).toHaveText(["Renault", "Mégane", "Mégane III", "Essence"]);
    await expect(page.getByRole("radio", { name: "Voiture" })).toBeChecked();
    await expect(page.getByRole("button", { name: /Continuer/ })).toHaveCount(1);
    await context.close();
  });

  test("version ADEME facultative : Clio V diesel, appliquée dès qu'elle est choisie", async ({ page }) => {
    await page.goto("/fr/vehicle");
    await pick(page, "Marque", "renault", "Renault");
    await pick(page, "Modèle", "clio", /^Clio$/);
    await choose(page, "Génération", /^Clio V \(/);
    await page.getByRole("radio", { name: "Diesel" }).check();
    await expect(selection(page)).toHaveCount(4);

    // Véhicule choisi : la sélection se change dans « Changer de véhicule » ; aucun bouton « Mettre à jour ».
    await choose(page, "Version (facultatif)", /1\s?461 cm³/);
    await expect(selection(page)).toHaveCount(5);
    await expect(page.getByLabel("Version (facultatif)")).toBeFocused();
  });

  test("génération inconnue et parcours en arabe (RTL)", async ({ page }) => {
    await page.goto("/ar/vehicle");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await pick(page, "العلامة التجارية", "peugeot", "Peugeot");
    await pick(page, "الطراز", "208", /^208$/);
    await choose(page, "الجيل", "لا أعرف");
    await page.getByRole("radio", { name: "كهربائي" }).check();
    await expect(selection(page)).toHaveText(["Peugeot", "208", "كهربائي"]);

    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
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
    await expect(selection(page)).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);
  });

  test("une valeur incohérente dans l'URL est ignorée", async ({ page }) => {
    const response = await page.goto("/fr/vehicle?make=999999&model=abc&energy=kerosene");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("combobox", { name: "Modèle", exact: true })).toHaveCount(0);
  });

  test("véhicule choisi : un seul bouton, « Changer de véhicule » replié (recherche et sélection), titres dans l'ordre", async ({ page }) => {
    await page.goto("/fr/vehicle?q=clio%204%20diesel");
    await page.locator(".vehicle-search__result").first().click();
    await expect(selection(page)).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);

    await expect(page.getByRole("button", { name: /Continuer|Mettre à jour/ })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Continuer ma demande" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Chercher un autre véhicule" })).toHaveCount(0);
    // « Changer de véhicule » replié : ni la recherche ni la sélection pas à pas ne sont affichées.
    const change = page.getByTestId("vehicle-change");
    await expect(change).not.toHaveAttribute("open");
    await expect(page.getByRole("combobox", { name: "Marque", exact: true })).toBeHidden();
    await change.getByText("Changer de véhicule").click();
    await expect(change.getByRole("searchbox", { name: "Modèle, génération, énergie" })).toBeVisible();
    await expect(change.getByRole("combobox", { name: "Marque", exact: true })).toHaveValue("Renault");
    await expect(page.getByRole("button", { name: /Continuer|Mettre à jour/ })).toHaveCount(1);

    // Un seul h1, aucun niveau de titre sauté.
    const levels = await page.locator("main :is(h1, h2, h3, h4, h5, h6)").evaluateAll((nodes) => nodes.map((node) => Number(node.tagName[1])));
    expect(levels[0]).toBe(1);
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    for (let i = 1; i < levels.length; i += 1) expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
  });

  test("énergies en grille régulière ; cylindrée et puissance alignées", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/fr/vehicle?q=clio%204%20diesel");
    await page.locator(".vehicle-search__result").first().click();
    await page.getByTestId("vehicle-change").getByText("Changer de véhicule").click();

    const energies = page.locator(".choices--grid").first().locator(".choice");
    const widths = await energies.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
    expect(widths.length).toBeGreaterThan(1);
    for (const width of widths) expect(Math.abs(width - widths[0]!)).toBeLessThanOrEqual(1);

    const [cc, hp] = await Promise.all([page.locator("#displacementCc").boundingBox(), page.locator("#powerHp").boundingBox()]);
    expect(cc!.y).toBe(hp!.y);
    expect(cc!.height).toBe(hp!.height);
  });

  test("cylindrée et puissance : bornes des paramètres ; une valeur hors bornes est signalée et jamais enregistrée", async ({ browser, page }) => {
    const range = async (key: string) =>
      (await sql().query("select value from settings where key = $1 and country_code is null", [key]))[0]?.value as { min: number; max: number };
    const displacement = await range("vehicle.displacement_cc_range");
    const power = await range("vehicle.power_hp_range");

    await page.goto("/fr/vehicle?q=clio%204%20diesel");
    await page.locator(".vehicle-search__result").first().click();
    await page.getByTestId("vehicle-change").getByText("Changer de véhicule").click();
    const cc = page.getByLabel("Cylindrée en cm³ (facultatif)");
    const hp = page.getByLabel("Puissance en ch (facultatif)");
    await expect(cc).toHaveAttribute("min", String(displacement.min));
    await expect(cc).toHaveAttribute("max", String(displacement.max));
    await expect(hp).toHaveAttribute("min", String(power.min));
    await expect(hp).toHaveAttribute("max", String(power.max));

    // Hors bornes dans l'URL : erreur, « Changer de véhicule » ouvert.
    const url = new URL(page.url());
    url.searchParams.set("displacementCc", String(displacement.max + 1));
    url.searchParams.set("powerHp", String(power.min));
    await page.goto(url.toString());
    await expect(page.getByTestId("vehicle-change")).toHaveAttribute("open");
    await expect(cc).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("alert").filter({ hasText: "Indiquez une cylindrée entre" })).toBeVisible();
    await expect(hp).not.toHaveAttribute("aria-invalid");

    // Avec JavaScript, le navigateur refuse l'envoi ; sans (contrôle contourné), le serveur renvoie à la page avec
    // l'erreur, et aucune demande n'est créée.
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await expect(page).toHaveURL(/\/fr\/vehicle\?/);
    const context = await browser.newContext({ javaScriptEnabled: false });
    const noScript = await context.newPage();
    await noScript.goto(url.toString());
    await noScript.getByRole("button", { name: "Continuer ma demande" }).click();
    await expect(noScript).toHaveURL(new RegExp(`/fr/vehicle\\?.*displacementCc=${displacement.max + 1}`));
    await expect(noScript.getByRole("alert").filter({ hasText: "Indiquez une cylindrée entre" })).toBeVisible();
    await context.close();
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

  test("catégories de véhicule : celles du paramètre, chacune définie, la première cochée", async ({ page }) => {
    const [row] = await sql().query("select value from settings where key = 'vehicle.types' and country_code is null");
    const types = row?.value as string[];
    await page.goto("/fr/vehicle?q=clio%204%20diesel");
    await page.locator(".vehicle-search__result").first().click();
    const radios = page.locator("input[name=vehicleType]");
    await expect(radios).toHaveCount(types.length);
    expect(await radios.evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value))).toEqual(types);
    await expect(radios.first()).toBeChecked();
    await expect(page.getByRole("radio", { name: "Voiture" })).toHaveAccessibleDescription(/4x4/);
    await expect(page.getByRole("radio", { name: "4x4" })).toHaveCount(0);
  });

  test("changer de langue (menu) conserve le véhicule choisi", async ({ page }) => {
    await page.goto("/fr/vehicle?q=clio%204%20diesel");
    await page.locator(".vehicle-search__result").first().click();
    await expect(selection(page)).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);
    await page.getByTestId("language-menu").click();
    await page.getByRole("link", { name: "English" }).click();
    await expect(page).toHaveURL(/\/en\/vehicle\?.*make=/);
    await expect(selection(page)).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);
  });
});
