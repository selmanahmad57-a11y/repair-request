import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./test";
import { sql, trackRequests, useOwnIp, WCAG } from "./support";

const requests = trackRequests();
/**
 * Recherches sans résultat : un seul long mot aléatoire, préfixe unique pour le nettoyage. Lettres seulement (un chiffre au
 * hasard pourrait ressembler à une plaque) ; pas de mot court, qui pourrait ressembler à un vrai terme du catalogue
 * (« wlibim c » contient « lim c », proche du synonyme « clim »).
 */
const missPrefix = `zqxw${Array.from(randomBytes(16), (b) => String.fromCharCode(97 + (b % 26))).join("")}`;
let missCount = 0;
const nextMissQuery = () => `${missPrefix}${String.fromCharCode(97 + missCount++)}`;

interface Result {
  type: "item" | "symptom";
  key: string;
  matchedTerm: string | null;
  probableItems: { key: string }[];
}

async function api(page: Page, q: string, energy: string, locale = "fr") {
  const response = await page.request.get(`/api/catalog/search?${new URLSearchParams({ q, locale, energy })}`);
  expect(response.ok()).toBe(true);
  return (await response.json()) as { tooShort: boolean; results: Result[] };
}

/** Demande « Renault Clio IV diesel », puis catalogue de pannes. */
async function openDieselCatalog(page: Page) {
  await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
  await page.locator(".vehicle-search__result").first().click();
  // Le bouton existe avant le choix : attendre que le véhicule soit appliqué.
  await expect(page.getByTestId("vehicle-selection")).toBeVisible();
  await page.getByRole("button", { name: "Continuer ma demande" }).click();
  await requests.tokenFrom(page);
  await page.getByRole("link", { name: "Choisir la panne" }).click();
  await expect(page).toHaveURL(/\/repair$/);
}

test.describe("F2 — recherche dans le catalogue : qualité (API)", () => {
  const cases: [string, string, string, string][] = [
    ["faute de frappe et élision", "colecteur dadmision", "diesel", "intake_manifold"],
    ["synonyme", "pipe d'admission", "diesel", "intake_manifold"],
    ["accents et casse", "FUMEE NOIRE", "diesel", "black_smoke"],
    ["phrase en langage courant", "la voiture tire a gauche", "electric", "pulls_to_side"],
    ["suggestion dès 2 caractères", "ab", "diesel", "abs_sensor"],
    ["faute sur une pièce", "amortiseur", "petrol", "shock_absorbers"],
  ];
  for (const [name, q, energy, key] of cases) {
    test(`${name} : « ${q} »`, async ({ page }) => {
      const { results } = await api(page, q, energy);
      expect(results.slice(0, 2).map((r) => r.key)).toContain(key);
    });
  }

  test("synonyme : le terme trouvé est indiqué", async ({ page }) => {
    const { results } = await api(page, "pipe d'admission", "diesel");
    expect(results[0]).toMatchObject({ key: "intake_manifold", matchedTerm: "pipe d'admission" });
  });

  test("recherche par symptôme : pièces probables compatibles", async ({ page }) => {
    const { results } = await api(page, "fumée noire", "diesel");
    expect(results[0]).toMatchObject({ type: "symptom", key: "black_smoke" });
    expect(results[0]?.probableItems.map((i) => i.key)).toEqual(expect.arrayContaining(["injectors", "egr_valve"]));
  });

  test("filtrage selon le véhicule : rien de thermique pour une électrique", async ({ page }) => {
    expect((await api(page, "fumée noire", "electric")).results).toEqual([]);
    expect((await api(page, "vidange", "electric")).results.map((r) => r.key)).not.toContain("oil_change");
    expect((await api(page, "vidange", "diesel")).results.map((r) => r.key)).toContain("oil_change");
    expect((await api(page, "autonomie", "diesel")).results).toEqual([]);
    expect((await api(page, "autonomie", "electric")).results[0]?.key).toBe("reduced_range");
  });

  test("dans la langue de l'utilisateur (arabe, portugais)", async ({ page }) => {
    const ar = await api(page, "الفرامل", "diesel", "ar");
    expect(ar.results.map((r) => r.key)).toEqual(expect.arrayContaining(["brake_pads_front"]));
    const pt = await api(page, "pastilhas", "diesel", "pt");
    expect(pt.results[0]?.key).toBe("brake_pads_front");
  });

  test("moins de 2 caractères : aucune recherche ; paramètres invalides refusés", async ({ page }) => {
    expect(await api(page, "a", "diesel")).toEqual({ tooShort: true, results: [], themes: [] });
    const bad = await page.request.get("/api/catalog/search?q=frein&locale=xx&energy=diesel");
    expect(bad.status()).toBe(400);
  });
});

test.describe("F2 — recherche dans le catalogue : interface", () => {
  test.beforeEach(async ({ page }) => useOwnIp(page));
  test.afterAll(async () => {
    await requests.cleanup();
    await sql().query("delete from search_misses where query like $1", [`${missPrefix}%`]);
  });

  test("suggestions pendant la frappe, tolérantes aux fautes", async ({ page }) => {
    await openDieselCatalog(page);
    await page.getByRole("searchbox", { name: "Rechercher un symptôme ou une pièce" }).fill("colecteur dadmision");
    const first = page.getByTestId("search-results").locator("li").first();
    await expect(first.locator(".issue-choice__label")).toHaveText("Collecteur d'admission");
    await expect(first.locator(".issue-choice__detail")).toHaveText("Moteur · pièce ou prestation");
    await expect(page.getByTestId("results-title")).toContainText("résultat pour « colecteur dadmision »");
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });

  test("sans JavaScript : formulaire validé par Entrée, synonyme indiqué", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await useOwnIp(page);
    // La création de la demande passe par une action serveur, utilisable sans JavaScript.
    await openDieselCatalog(page);
    await page.getByRole("searchbox").fill("pipe d'admission");
    await page.getByRole("searchbox").press("Enter");
    const first = page.getByTestId("search-results").locator("li").first();
    await expect(first).toContainText("Collecteur d'admission");
    await expect(first).toContainText("trouvé avec « pipe d'admission »");
    await context.close();
  });

  test("recherche validée sans résultat : message et enregistrement dans search_misses", async ({ page }) => {
    const query = nextMissQuery();
    await openDieselCatalog(page);
    await page.getByRole("searchbox").fill(query);
    // Entrée avec JavaScript : recherche immédiate sans recharger la page, enregistrée par une action serveur.
    await page.getByRole("searchbox").press("Enter");
    await expect(page.getByTestId("results-title")).toHaveText(`Aucun résultat pour « ${query} »`);
    await expect.poll(async () => (await sql().query("select count(*)::int as n from search_misses where query = $1", [query]))[0]?.n).toBe(1);

    const rows = await sql().query(
      `select m.language, m.energy, mo.name as model, g.name as generation, m.normalized_query
       from search_misses m join vehicle_models mo on mo.id = m.model_id left join vehicle_generations g on g.id = m.generation_id
       where m.query = $1`,
      [query],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ language: "fr", energy: "diesel", model: "Clio", generation: "Clio IV" });
  });

  test("plaque, téléphone et e-mail sont masqués avant l'enregistrement", async ({ page }) => {
    const query = nextMissQuery();
    await openDieselCatalog(page);
    await page.getByRole("searchbox").fill(`${query} AB-123-CD 06 12 34 56 78 jean@example.fr`);
    await page.getByRole("searchbox").press("Enter");
    await expect(page.getByTestId("results-title")).toContainText("Aucun résultat");
    await expect.poll(async () => (await sql().query("select count(*)::int as n from search_misses where query like $1", [`${query} %`]))[0]?.n).toBe(1);
    const rows = await sql().query("select query, normalized_query from search_misses where query like $1", [`${query} %`]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.query).toBe(`${query} [plate] [phone] [email]`);
    for (const value of [rows[0]?.query, rows[0]?.normalized_query]) {
      expect(value).not.toMatch(/AB-?123-?CD|ab 123 cd|0612|example/i);
    }
  });

  test("les suggestions pendant la frappe ne sont pas enregistrées comme recherches sans résultat", async ({ page }) => {
    const query = nextMissQuery();
    await openDieselCatalog(page);
    await page.getByRole("searchbox").fill(query);
    await expect(page.getByTestId("results-title")).toContainText("Aucun résultat");
    const rows = await sql().query("select count(*)::int as n from search_misses where query = $1", [query]);
    expect(rows[0]?.n).toBe(0);
  });

  test("en arabe (RTL) : recherche accessible", async ({ page }) => {
    await page.goto(`/ar/vehicle?${new URLSearchParams({ q: "208 ii كهربائي" })}`);
    await page.locator(".vehicle-search__result").first().click();
    // Le bouton existe avant le choix : attendre que le véhicule soit appliqué.
    await expect(page.getByTestId("vehicle-selection")).toBeVisible();
    await page.getByRole("button", { name: "متابعة طلبي" }).click();
    await requests.tokenFrom(page);
    await page.getByRole("link", { name: "اختيار العطل" }).click();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await page.getByRole("searchbox").fill("الفرامل");
    await expect(page.getByTestId("search-results").locator("li").first()).toContainText("الفرامل");
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });
});
