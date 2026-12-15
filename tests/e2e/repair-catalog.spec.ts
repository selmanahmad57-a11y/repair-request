import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests, useOwnIp, WCAG } from "./support";

const requests = trackRequests();
// hardcode-ok: largeur du critère WCAG 1.4.10 (contenu sans défilement horizontal à 320 px CSS)
const NARROW = { width: 320, height: 640 };

/**
 * Crée une demande depuis la recherche véhicule, puis ouvre l'étape « panne ».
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
const AR = { create: "متابعة طلبي", choose: "اختيار العطل" };
const entry = (page: Page, key: string) => page.locator(`[data-key="${key}"]`);
const theme = (page: Page, key: string) => page.getByTestId(`theme-${key}`);
const openTheme = (page: Page, key: string) => theme(page, key).locator(":scope > summary").click();
const horizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("F2 — étape « panne » : catalogue filtré selon le véhicule", () => {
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

    await openTheme(page, "engine");
    const smoke = theme(page, "engine").locator('[data-key="black_smoke"]');
    await expect(smoke).toContainText("Fumée noire à l'échappement");
    await expect(smoke.locator(".issue-card__hint")).toHaveText("Pièces probables : Injecteurs, Vanne EGR et Turbocompresseur");

    const items = page.getByTestId("items-engine");
    await items.locator("summary").click();
    await expect(items.getByText("Bougies de préchauffage")).toBeVisible();
    await expect(items.getByText("Collecteur d'admission")).toBeVisible();
  });

  test("présentation : 6 à 8 symptômes fréquents, thèmes repliés, lien vers la description libre", async ({ page }) => {
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    const frequent = page.getByTestId("frequent").locator("li");
    expect(await frequent.count()).toBeGreaterThanOrEqual(6);
    expect(await frequent.count()).toBeLessThanOrEqual(8);
    await expect(frequent.first()).toContainText("Bruit au freinage");
    await expect(page.getByTestId("themes").locator(":scope > details")).not.toHaveCount(0);
    await expect(page.getByTestId("themes").locator(":scope > details[open]")).toHaveCount(0);
    await expect(theme(page, "brakes").locator('[data-key="brake_noise"]')).toBeHidden();

    await page.getByTestId("not-found-link").click();
    await expect(page).toHaveURL(/\/request\/[A-Za-z0-9_-]{43}\/describe$/);
  });

  test("carte cliquable : toute la carte coche, étiquettes retirables, compteur du thème, envoi", async ({ page }) => {
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    const card = page.getByTestId("frequent").locator('[data-key="brake_noise"]');
    const box = card.getByRole("checkbox", { name: "Bruit au freinage" });

    // Un appui sur la description (pièces probables) coche aussi : la carte entière est le <label>.
    await card.locator(".issue-card__hint").click();
    await expect(box).toBeChecked();
    const chips = page.getByTestId("selection").locator(".chip");
    await expect(chips).toHaveText(["Bruit au freinage"]);
    await expect(theme(page, "brakes").getByTestId("theme-count")).toHaveText("1 choisi");
    await expect(page.getByTestId("selection-count")).toHaveText("1 panne choisie (au plus 5)");

    // Même symptôme dans son thème : case déjà cochée (une seule sélection).
    await openTheme(page, "brakes");
    await expect(theme(page, "brakes").locator('[data-key="brake_noise"] input')).toBeChecked();

    // Retrait par l'étiquette.
    await page.getByRole("button", { name: "Retirer « Bruit au freinage »" }).click();
    await expect(box).not.toBeChecked();
    await expect(chips).toHaveCount(0);
    await expect(theme(page, "brakes").getByTestId("theme-count")).toHaveCount(0);

    // Au clavier : Espace coche la carte qui a le focus ; le contour est porté par la carte.
    await box.focus();
    await page.keyboard.press("Space");
    await expect(box).toBeChecked();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(box).toBeFocused();
    const outline = await card.locator("label").evaluate((label) => getComputedStyle(label).outlineStyle);
    expect(outline).toBe("solid");

    await page.getByTestId("issues-submit").click();
    await expect(page).toHaveURL(/\/request\/[A-Za-z0-9_-]{43}\/location$/);
    // Choix enregistré : la page rechargée le montre.
    await page.goto(page.url().replace(/location$/, "repair"));
    await expect(page.getByTestId("selection").locator(".chip")).toHaveText(["Bruit au freinage"]);
  });

  test("recherche : filtre en direct par synonyme ; plafond de pannes annoncé", async ({ page }) => {
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    await page.getByRole("searchbox").fill("pipe d'admission");
    const results = page.getByTestId("search-results");
    await expect(results.locator("li").first()).toContainText("Collecteur d'admission");
    await expect(page.getByTestId("frequent")).toHaveCount(0);
    await expect(page.getByTestId("themes")).toHaveCount(0);
    await expect(page.getByTestId("not-found-link")).toBeVisible();
    await results.locator("li").first().locator("label").click();
    await expect(page.getByTestId("selection").locator(".chip")).toHaveText(["Collecteur d'admission"]);

    await page.getByRole("searchbox").fill("");
    await expect(page.getByTestId("themes")).toBeVisible();
    const frequent = page.getByTestId("frequent").locator("label");
    for (let index = 0; index < 4; index++) await frequent.nth(index).click();
    await expect(page.getByTestId("selection").locator(".chip")).toHaveCount(5);
    await frequent.nth(4).click();
    await expect(page.getByTestId("frequent").locator("input").nth(4)).not.toBeChecked();
    await expect(page.getByTestId("selection-count")).toHaveText("Cochez au plus 5 pannes.");
  });

  test("écran étroit (320 px) : un seul thème ouvert à la fois, sans défilement horizontal", async ({ page }) => {
    await page.setViewportSize(NARROW);
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    await openTheme(page, "engine");
    await openTheme(page, "brakes");
    await expect(page.getByTestId("themes").locator(":scope > details[open]")).toHaveCount(1);
    await expect(theme(page, "brakes")).toHaveAttribute("open", "");
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  // L'envoi sans JavaScript n'est pas vérifié ici : avec Referrer-Policy: no-referrer, le navigateur envoie
  // « Origin: null » et Next.js refuse l'action serveur (contrôle CSRF) ; limite connue, signalée.
  test("sans JavaScript : thèmes repliables natifs, carte entière cliquable, case nommée pour l'envoi", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await useOwnIp(page);
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    await openTheme(page, "brakes");
    const card = theme(page, "brakes").locator('[data-key="brake_noise"]');
    await card.locator(".issue-card__label").click();
    await expect(card.locator("input")).toBeChecked();
    await expect(card.locator("input")).toHaveAttribute("name", "issue");
    await expect(card.locator("input")).toHaveAttribute("form", "issues-form");
    await context.close();
  });

  test("en arabe (RTL) à 320 px : catalogue traduit, sélection et thèmes accessibles", async ({ page }) => {
    await page.setViewportSize(NARROW);
    await openCatalog(page, "ar", "208 ii كهربائي", AR);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("ما هو العطل؟");
    await expect(entry(page, "traction_battery").first()).toContainText("بطارية الجر");
    await expect(entry(page, "oil_change")).toHaveCount(0);

    await page.getByTestId("frequent").locator("label").first().click();
    await expect(page.getByTestId("selection").locator(".chip")).toHaveCount(1);
    await openTheme(page, "ev_hybrid");
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });

  test("jeton invalide : page 404, en-têtes de confidentialité", async ({ page }) => {
    const response = await page.goto("/fr/request/pas-un-jeton/repair");
    expect(response?.status()).toBe(404);
    expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  });
});
