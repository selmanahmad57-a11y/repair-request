import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests, useOwnIp, WCAG } from "./support";

const requests = trackRequests();

/**
 * Crée une demande depuis la recherche véhicule, puis ouvre le catalogue de pannes.
 * La requête doit désigner une génération (« 208 ii … ») : un modèle seul laisse la sélection incomplète.
 */
async function openCatalog(page: Page, locale: string, query: string, labels: { create: string; choose: string }) {
  await page.goto(`/${locale}/vehicle?${new URLSearchParams({ q: query })}`);
  await page.locator(".vehicle-search__result").first().click();
  await expect(page.getByRole("status").getByRole("listitem")).not.toHaveCount(0);
  await page.getByRole("button", { name: labels.create }).click();
  await requests.tokenFrom(page);
  await page.getByRole("link", { name: labels.choose }).click();
  await expect(page).toHaveURL(/\/request\/[A-Za-z0-9_-]{43}\/repair$/);
}

const FR = { create: "Continuer ma demande", choose: "Choisir la panne" };
const entry = (page: Page, key: string) => page.locator(`[data-key="${key}"]`);

test.describe("F2 — catalogue de pannes filtré selon le véhicule", () => {
  test.beforeEach(async ({ page }) => useOwnIp(page));
  test.afterAll(async () => requests.cleanup());

  test("voiture électrique : pas de vidange ni de fumée noire, batterie de traction proposée", async ({ page }) => {
    await openCatalog(page, "fr", "208 ii électrique", FR);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quelle est la panne ?");
    await expect(page.locator(".lead")).toContainText("Peugeot 208");
    await expect(page.locator(".lead")).toContainText("Électrique");

    for (const key of ["oil_change", "oil_and_filters", "spark_plugs", "clutch_kit", "black_smoke", "engine_warning_light"]) {
      await expect(entry(page, key)).toHaveCount(0);
    }
    await expect(page.getByTestId("items-exhaust")).toHaveCount(0);
    for (const key of ["traction_battery", "brake_pads_front", "reduced_range", "charging_fails"]) {
      await expect(entry(page, key).first()).toBeAttached();
    }

    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });

  test("diesel : symptôme → pièces probables ; bougies de préchauffage, sans batterie de traction", async ({ page }) => {
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    await expect(entry(page, "traction_battery")).toHaveCount(0);
    await expect(entry(page, "reduced_range")).toHaveCount(0);

    const smoke = entry(page, "black_smoke");
    await smoke.locator("summary", { hasText: "Fumée noire à l'échappement" }).click();
    await expect(smoke.getByText("Pièces ou prestations probables :")).toBeVisible();
    await expect(smoke.locator("li").first()).toHaveText("Injecteurs");
    await expect(smoke.getByText("Vanne EGR")).toBeVisible();

    const engine = page.getByTestId("items-engine");
    await engine.locator("summary").click();
    await expect(engine.getByText("Bougies de préchauffage")).toBeVisible();
    await expect(engine.getByText("Collecteur d'admission")).toBeVisible();
  });

  test("en arabe (RTL) : catalogue traduit et accessible", async ({ page }) => {
    await openCatalog(page, "ar", "208 ii كهربائي", { create: "متابعة طلبي", choose: "اختيار العطل" });
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("ما هو العطل؟");
    await expect(entry(page, "traction_battery").first()).toContainText("بطارية الجر");
    await expect(entry(page, "oil_change")).toHaveCount(0);
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });

  test("jeton invalide : page 404, en-têtes de confidentialité", async ({ page }) => {
    const response = await page.goto("/fr/request/pas-un-jeton/repair");
    expect(response?.status()).toBe(404);
    expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  });
});
