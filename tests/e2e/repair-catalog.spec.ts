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
const tile = (page: Page, key: string) => page.getByTestId(`theme-${key}`);
const chips = (page: Page) => page.getByTestId("selection").locator(".chip");
const horizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Ouvre un thème depuis sa tuile : il remplace la grille. */
async function openTheme(page: Page, key: string) {
  await tile(page, key).click();
  await expect(page.getByTestId("theme-view")).toHaveAttribute("data-theme", key);
}

test.describe("F2 — étape « panne » : catalogue filtré selon le véhicule", () => {
  test.beforeEach(async ({ page }) => useOwnIp(page));
  test.afterAll(async () => requests.cleanup());

  test("voiture électrique : pas de vidange ni de fumée noire, thème « électrique », remplaçant parmi les plus demandés", async ({ page }) => {
    await openCatalog(page, "fr", "208 ii électrique", FR);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quel est le problème\u202f?");
    await expect(page.getByTestId("vehicle")).toContainText("Peugeot");
    await expect(page.getByTestId("vehicle")).toContainText("Électrique");

    // Voyant moteur (thermique) masqué : le suivant de la liste du paramètre le remplace.
    const frequent = page.getByTestId("frequent").locator("li");
    await expect(frequent).toHaveCount(6);
    await expect(entry(page, "engine_warning_light")).toHaveCount(0);
    await expect(page.getByTestId("frequent").locator('[data-key="battery_warning"]')).toBeVisible();
    await expect(tile(page, "exhaust")).toHaveCount(0);
    await expect(page.getByTestId("themes").locator(":scope > li")).toHaveCount(9);

    await openTheme(page, "ev_hybrid");
    for (const key of ["traction_battery", "reduced_range", "charging_fails"]) await expect(entry(page, key)).toBeAttached();
    await page.getByTestId("all-themes").click();
    await openTheme(page, "engine");
    for (const key of ["oil_change", "oil_and_filters", "spark_plugs", "black_smoke", "engine_warning_light"]) await expect(entry(page, key)).toHaveCount(0);

    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });

  test("accueil : 6 plus demandés, 9 thèmes (icône, 3 exemples, ordre du catalogue), carte de description, bouton désactivé", async ({ page }) => {
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    await expect(page.getByTestId("frequent").locator(".issue-choice__label")).toHaveText([
      "Voyant moteur allumé",
      "Bruit au freinage",
      "La voiture ne démarre pas",
      "La climatisation ne fait plus de froid",
      "Révision ou entretien à faire",
      "Préparer le contrôle technique",
    ]);
    const tiles = page.getByTestId("themes").locator(".theme-tile");
    await expect(tiles.locator(".theme-tile__label")).toHaveText([
      "Moteur",
      "Freins",
      "Direction, suspension et pneus",
      "Électricité",
      "Embrayage et transmission",
      "Climatisation",
      "Échappement",
      "Carrosserie et vitrage",
      "Entretien",
    ]);
    await expect(tile(page, "engine").locator(".theme-tile__examples")).toHaveText("Voyant, fumée, puissance");
    await expect(tile(page, "engine").locator("svg")).toHaveCount(1);
    // Deux colonnes.
    const [first, second] = await Promise.all([tiles.nth(0).boundingBox(), tiles.nth(1).boundingBox()]);
    expect(first?.y).toBe(second?.y);

    const submit = page.getByTestId("issues-submit");
    await expect(submit).toHaveText("Continuer · 0 symptôme");
    await expect(submit).toBeDisabled();
    await expect(page.getByTestId("describe-title")).toHaveText("Je ne trouve pas mon problème");
    await page.getByTestId("describe-link").click();
    await expect(page).toHaveURL(/\/request\/[A-Za-z0-9_-]{43}\/describe$/);
  });

  test("thème ouvert à la place de la grille, badge « Urgent », « Tous les thèmes » ; pièces repliées", async ({ page }) => {
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    await openTheme(page, "brakes");
    await expect(page.getByTestId("themes")).toHaveCount(0);
    await expect(page.getByTestId("frequent")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 2, name: "Freins" })).toBeFocused();
    await expect(entry(page, "soft_brake_pedal").getByTestId("urgent")).toHaveText("Urgent");
    await expect(entry(page, "brake_noise").getByTestId("urgent")).toHaveCount(0);
    await expect(entry(page, "soft_brake_pedal").getByRole("checkbox", { name: "Pédale de frein molle" })).toBeVisible();

    await page.getByTestId("all-themes").click();
    await expect(tile(page, "brakes")).toBeFocused();
    await openTheme(page, "engine");
    const items = page.getByTestId("items-engine");
    await items.locator("summary").click();
    await expect(items.getByText("Bougies de préchauffage")).toBeVisible();
    await expect(entry(page, "black_smoke")).toContainText("Fumée noire à l'échappement");
  });

  test("carte cliquable en entier, étiquettes retirables, compteur de la tuile, clavier, envoi", async ({ page }) => {
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    await openTheme(page, "brakes");
    const card = entry(page, "soft_brake_pedal");
    const box = card.getByRole("checkbox", { name: "Pédale de frein molle" });

    // Un appui sur le badge coche aussi : la carte entière est le <label>.
    await card.getByTestId("urgent").click();
    await expect(box).toBeChecked();
    await expect(chips(page)).toHaveText(["Pédale de frein molle"]);
    await expect(page.getByTestId("issues-submit")).toHaveText("Continuer · 1 symptôme");
    await expect(page.getByTestId("issues-submit")).toBeEnabled();
    await expect(page.getByTestId("selection-count")).toHaveText("1 panne choisie, au plus 5.");

    await page.getByTestId("all-themes").click();
    await expect(tile(page, "brakes").getByTestId("theme-count")).toContainText("1 choisi");
    // Pastille « les plus demandés » : même sélection que les cartes.
    await page.getByTestId("frequent").locator('[data-key="brake_noise"] label').click();
    await expect(chips(page)).toHaveText(["Pédale de frein molle", "Bruit au freinage"]);
    await expect(tile(page, "brakes").getByTestId("theme-count")).toContainText("2 choisis");

    // Retrait d'un appui sur l'étiquette.
    await page.getByRole("button", { name: "Retirer « Pédale de frein molle »" }).click();
    await expect(chips(page)).toHaveText(["Bruit au freinage"]);

    // Au clavier : Espace coche la carte qui a le focus ; le contour est porté par la carte.
    await openTheme(page, "brakes");
    const again = entry(page, "soft_brake_pedal").getByRole("checkbox");
    await again.focus();
    await page.keyboard.press("Space");
    await expect(again).toBeChecked();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(again).toBeFocused();
    const outline = await entry(page, "soft_brake_pedal").locator("label").evaluate((label) => getComputedStyle(label).outlineStyle);
    expect(outline).toBe("solid");

    await page.getByTestId("issues-submit").click();
    await expect(page).toHaveURL(/\/request\/[A-Za-z0-9_-]{43}\/location$/);
    // Choix enregistré : la page rechargée le montre.
    await page.goto(page.url().replace(/location$/, "repair"));
    await expect(chips(page)).toHaveText(["Bruit au freinage", "Pédale de frein molle"]);
  });

  test("recherche : mots vides ignorés, « trouvé avec », thème trouvé par son nom, pièce ; plafond annoncé", async ({ page }) => {
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    const search = page.getByRole("searchbox", { name: "Rechercher un symptôme ou une pièce" });
    await expect(search).toHaveAttribute("placeholder", "Ex. : ça grince quand je freine");
    await search.fill("ça grince quand je freine");
    const results = page.getByTestId("search-results");
    await expect(page.getByTestId("results-title")).toHaveText("1 résultat pour « ça grince quand je freine »");
    await expect(results.locator("li").first()).toContainText("Bruit au freinage");
    await expect(results.locator("li").first()).toContainText("Freins · trouvé avec « frein qui grince »");
    await expect(page.getByTestId("frequent")).toHaveCount(0);
    await expect(page.getByTestId("themes")).toHaveCount(0);
    await expect(page.getByTestId("describe-link")).toBeVisible();
    await results.locator("li").first().locator("label").click();
    await expect(chips(page)).toHaveText(["Bruit au freinage"]);

    // Nom de thème : raccourci qui ouvre le thème.
    await search.fill("clim");
    await page.getByTestId("search-themes").getByRole("link", { name: /Climatisation/ }).click();
    await expect(page.getByTestId("theme-view")).toHaveAttribute("data-theme", "air_conditioning");
    await expect(search).toHaveValue("");

    await search.fill("pipe d'admission");
    await expect(results.locator("li").first()).toContainText("Collecteur d'admission");
    await expect(results.locator("li").first()).toContainText("pièce ou prestation · trouvé avec « pipe d'admission »");

    // Rien trouvé : la carte de description change de titre.
    await search.fill("zqxwvbnmzqxw");
    await expect(page.getByTestId("results-title")).toHaveText("Aucun résultat pour « zqxwvbnmzqxw »");
    await expect(page.getByTestId("describe-title")).toHaveText("Décrivez-le avec vos mots");
    // Recherche effacée : retour au thème ouvert avant la recherche, puis à la grille.
    await page.getByTestId("search-clear").click();
    await expect(page.getByTestId("describe-title")).toHaveText("Je ne trouve pas mon problème");
    await expect(page.getByTestId("theme-view")).toHaveAttribute("data-theme", "air_conditioning");
    await page.getByTestId("all-themes").click();

    const frequent = page.getByTestId("frequent").locator("label");
    for (let index = 2; index < 6; index++) await frequent.nth(index).click();
    await expect(chips(page)).toHaveCount(5);
    await frequent.nth(0).click();
    await expect(page.getByTestId("frequent").locator("input").nth(0)).not.toBeChecked();
    await expect(page.getByTestId("selection-count")).toHaveText("Cochez au plus 5 pannes.");
  });

  test("écran étroit (320 px) : tuiles sur 2 colonnes, thème ouvert seul, sans défilement horizontal", async ({ page }) => {
    await page.setViewportSize(NARROW);
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    const tiles = page.getByTestId("themes").locator(".theme-tile");
    const [first, second] = await Promise.all([tiles.nth(0).boundingBox(), tiles.nth(1).boundingBox()]);
    expect(first?.y).toBe(second?.y);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await openTheme(page, "steering_suspension");
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    // Bouton fixé en bas de l'écran.
    const bar = await page.locator(".issue-picker__bar").boundingBox();
    expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBeLessThanOrEqual(NARROW.height);
  });

  // L'envoi sans JavaScript n'est pas vérifié ici : avec Referrer-Policy: no-referrer, le navigateur envoie
  // « Origin: null » et Next.js refuse l'action serveur (contrôle CSRF) ; limite connue, signalée.
  test("sans JavaScript : thème ouvert par lien, carte entière cliquable, case nommée pour l'envoi, bouton actif", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await useOwnIp(page);
    await openCatalog(page, "fr", "clio 4 diesel", FR);
    await expect(page.getByTestId("issues-submit")).toBeEnabled();
    await tile(page, "brakes").click();
    await expect(page).toHaveURL(/\/repair\?theme=brakes$/);
    const card = entry(page, "brake_noise");
    await card.locator(".issue-choice__label").click();
    await expect(card.locator("input")).toBeChecked();
    await expect(card.locator("input")).toHaveAttribute("name", "issue");
    await expect(card.locator("input")).toHaveAttribute("form", "issues-form");
    await page.getByTestId("all-themes").click();
    await expect(page.getByTestId("themes")).toBeVisible();
    await context.close();
  });

  test("en arabe (RTL) à 320 px : catalogue traduit, sélection, thème et recherche accessibles", async ({ page }) => {
    await page.setViewportSize(NARROW);
    await openCatalog(page, "ar", "208 ii كهربائي", AR);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("ما هي المشكلة؟");
    await expect(tile(page, "ev_hybrid")).toContainText("الشحن، المدى، البطارية");

    await page.getByTestId("frequent").locator("label").first().click();
    await expect(chips(page)).toHaveCount(1);
    await expect(page.getByTestId("issues-submit")).toHaveText("متابعة · عَرَض واحد");
    await openTheme(page, "ev_hybrid");
    await expect(entry(page, "traction_battery")).toContainText("بطارية الجر");
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    let results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);

    await page.getByRole("searchbox").fill("صرير عند الفرملة");
    await expect(page.getByTestId("search-results").locator("li").first()).toContainText("صوت عند الفرملة");
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });

  test("jeton invalide : page 404, en-têtes de confidentialité", async ({ page }) => {
    const response = await page.goto("/fr/request/pas-un-jeton/repair");
    expect(response?.status()).toBe(404);
    expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  });
});
