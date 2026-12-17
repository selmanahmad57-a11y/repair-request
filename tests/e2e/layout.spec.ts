import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { garageRun } from "./garage-support";
import { seedGarage } from "./fixtures";
import { chooseCatalogItem, sql, trackRequests, useOwnIp } from "./support";
import { expect, test, type Page } from "./test";

/**
 * Mise en page du parcours de demande : chaque étape, dans les 4 langues, à 320, 390, 1280 et 1440 px.
 * - aucun défilement horizontal ;
 * - ordinateur (≥ 1024 px) : contenu centré, résumé de la demande à droite (à gauche en arabe), bouton principal à la
 *   fin du formulaire (pas de barre fixe) ;
 * - mobile : pas de résumé ; barre du bouton fixée en bas, qui ne cache jamais un champ qui reçoit le focus ;
 * - « Étape n sur 4 » sur chaque étape.
 * Une capture de chaque page est jointe au rapport ; avec LAYOUT_SHOTS_DIR, elle est aussi écrite dans ce dossier.
 */
const WIDTHS = [320, 390, 1280, 1440] as const;
// hardcode-ok: point de rupture de la mise en page ordinateur (globals.css, 64rem), technique
const DESKTOP_MIN_WIDTH = 1024;
// hardcode-ok: hauteur de fenêtre des captures (format téléphone / écran d'ordinateur), technique
const heightFor = (width: number) => (width >= DESKTOP_MIN_WIDTH ? 900 : 780);
const LOCALES = ["fr", "en", "pt", "ar"] as const;
const shotsDir = process.env.LAYOUT_SHOTS_DIR;
// hardcode-ok: attente d'une navigation (envoi de formulaire, compilation au premier passage en développement), technique
const NAVIGATION = { timeout: 120_000 };

const run = garageRun();
const requests = trackRequests();
let token = "";
let vehicleQuery = "";

test.describe.configure({ mode: "serial" });
// Largeurs fixées par chaque test : projet desktop seulement (l'émulation mobile imposerait sa propre fenêtre).
test.skip(({ isMobile }) => isMobile, "largeurs fixées par chaque test, sur le projet desktop");

test.beforeAll(async ({ browser }) => {
  const garage = await seedGarage(run);
  const page = await browser.newPage();
  await useOwnIp(page);
  // Demande menée jusqu'aux coordonnées (non envoyée) : toutes les étapes s'ouvrent.
  await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
  await page.locator(".vehicle-search__result").first().click();
  await expect(page.getByTestId("vehicle-summary")).toBeVisible(NAVIGATION);
  vehicleQuery = new URL(page.url()).search;
  await page.getByRole("button", { name: "Continuer ma demande" }).click();
  token = await requests.tokenFrom(page);
  await page.goto(`/fr/request/${token}/repair`);
  await chooseCatalogItem(page, garage.item);
  await page.getByTestId("issues-submit").click();
  await expect(page).toHaveURL(/\/location$/, NAVIGATION);
  await page.locator("#city").fill("Angers");
  await page.locator("form button[type=submit]").first().click();
  await expect(page).toHaveURL(/\/garages$/, NAVIGATION);
  for (const checked of await page.locator("input[name=garage]:checked").all()) await checked.uncheck();
  await page.locator(`[data-garage="${garage.slug}"] input[name=garage]`).check();
  await page.getByTestId("garages-submit").click();
  await expect(page).toHaveURL(/\/contact$/, NAVIGATION);
  await page.close();
});

test.afterAll(async () => {
  await requests.cleanup();
  await run.cleanup();
});

const pages: { name: string; path: () => string; aside: boolean }[] = [
  { name: "vehicle-empty", path: () => "/vehicle", aside: true },
  { name: "vehicle-chosen", path: () => `/vehicle${vehicleQuery}`, aside: true },
  { name: "request", path: () => `/request/${token}`, aside: true },
  { name: "repair", path: () => `/request/${token}/repair`, aside: true },
  { name: "describe", path: () => `/request/${token}/describe`, aside: true },
  { name: "location", path: () => `/request/${token}/location`, aside: true },
  { name: "garages", path: () => `/request/${token}/garages`, aside: true },
  { name: "contact", path: () => `/request/${token}/contact`, aside: true },
];

/** Aucun champ ni bouton du formulaire ne reste caché sous la barre fixée en bas quand il reçoit le focus. */
async function expectBarNeverHidesFocus(page: Page) {
  const bar = page.locator(".step-bar").first();
  if ((await bar.count()) === 0) return;
  const fields = page.locator("main :is(input:not([type=hidden]), select, textarea):visible");
  const count = await fields.count();
  for (let index = 0; index < count; index += 1) {
    const field = fields.nth(index);
    // Champ placé après la barre dans la page (ex. bouton de la barre lui-même) : non concerné.
    const after = await field.evaluate((element) => {
      const barElement = document.querySelector(".step-bar");
      return Boolean(barElement && (barElement.contains(element) || barElement.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    if (after) continue;
    await field.focus();
    const [fieldBox, barBox] = await Promise.all([field.boundingBox(), bar.boundingBox()]);
    if (!fieldBox || !barBox) continue;
    expect(fieldBox.y + fieldBox.height, `champ ${index} sous la barre`).toBeLessThanOrEqual(barBox.y + 1);
  }
}

for (const width of WIDTHS) {
  for (const locale of LOCALES) {
    test(`${width} px — ${locale}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: heightFor(width) });
      for (const target of pages) {
        await page.goto(`/${locale}${target.path()}`);
        await expect(page.locator("h1")).toBeVisible(NAVIGATION);
        await expect(page.getByTestId("step-progress"), target.name).toHaveText(/\d+.*4/);

        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${target.name} : défilement horizontal`).toBeLessThanOrEqual(0);

        const aside = page.getByTestId("journey-aside");
        const bar = page.locator(".step-bar").first();
        if (width >= DESKTOP_MIN_WIDTH) {
          if (target.aside) {
            await expect(aside, target.name).toBeVisible();
            const [main, side] = await Promise.all([page.locator(".journey-layout > .journey").boundingBox(), aside.boundingBox()]);
            if (locale === "ar") expect(side!.x + side!.width, target.name).toBeLessThanOrEqual(main!.x);
            else expect(side!.x, target.name).toBeGreaterThanOrEqual(main!.x + main!.width);
          }
          // Contenu centré dans la fenêtre.
          const layout = (await page.locator(".journey-layout").boundingBox())!;
          expect(Math.abs(layout.x - (width - layout.x - layout.width)), `${target.name} : centré`).toBeLessThanOrEqual(2);
          if ((await bar.count()) > 0) expect(await bar.evaluate((element) => getComputedStyle(element).position)).toBe("static");
        } else {
          await expect(aside).toBeHidden();
          if ((await bar.count()) > 0) {
            expect(await bar.evaluate((element) => getComputedStyle(element).position)).toBe("sticky");
            await expectBarNeverHidesFocus(page);
            await page.evaluate(() => window.scrollTo(0, 0));
          }
        }

        // Capture de toute la page, barre du bouton à sa place dans le flux (sinon, figée au bas de la première
        // fenêtre, elle masquerait l'image) ; sur mobile, aussi l'écran tel qu'il s'affiche, barre comprise.
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.evaluate(() => window.scrollTo(0, 0));
        // (style posé par le CSSOM : une balise <style> injectée serait bloquée par la CSP.)
        const pinBar = (position: string) =>
          page.evaluate((value) => {
            for (const element of document.querySelectorAll<HTMLElement>(".step-bar")) element.style.position = value;
          }, position);
        const shots = [{ suffix: "", fullPage: true }];
        if (width < DESKTOP_MIN_WIDTH && (await bar.count()) > 0) shots.push({ suffix: "-screen", fullPage: false });
        for (const { suffix, fullPage } of shots) {
          const name = `${width}-${locale}-${target.name}${suffix}`;
          await pinBar(fullPage ? "static" : "");
          const body = await page.screenshot({ fullPage });
          await testInfo.attach(name, { body, contentType: "image/png" });
          if (shotsDir) {
            mkdirSync(shotsDir, { recursive: true });
            writeFileSync(join(shotsDir, `${name}.png`), body);
          }
        }
      }
    });
  }
}

test("le menu des langues s'ouvre au clavier, se referme avec Échap et garde la page", async ({ page }) => {
  await page.goto(`/fr/vehicle${vehicleQuery}`);
  const button = page.getByTestId("language-menu");
  await expect(button).toHaveAccessibleName("Langue : Français");
  await button.focus();
  await page.keyboard.press("Enter");
  const english = page.getByRole("link", { name: "English" });
  await expect(english).toBeVisible();
  await expect(page.getByRole("link", { name: "العربية" })).toHaveAttribute("lang", "ar");
  await expect(page.getByRole("link", { name: "Français" })).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Escape");
  await expect(english).toBeHidden();
  await expect(button).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Français" })).toBeFocused();
  await english.click();
  await expect(page).toHaveURL(/\/en\/vehicle\?.*make=/);
  await expect(page.getByTestId("language-menu")).toHaveAccessibleName("Language: English");
});

test("les sources des données sont sur leur page, liée depuis le pied de page", async ({ page }) => {
  await page.goto("/fr/vehicle");
  await expect(page.getByRole("heading", { name: /Sources/ })).toHaveCount(0);
  await page.getByRole("contentinfo").getByRole("link", { name: "Sources des données" }).click();
  await expect(page).toHaveURL(/\/fr\/sources$/);
  const sources = page.getByTestId("data-sources");
  await expect(sources.getByRole("link", { name: "Wikidata" })).toBeVisible();
  await expect(sources.getByRole("link", { name: "ADEME — Car Labelling" })).toBeVisible();
  await expect(sources).toContainText("Licence Ouverte v2.0");
  const [row] = await sql().query("select count(*)::int as count from data_sources");
  await expect(sources.getByRole("listitem")).toHaveCount(Number(row?.count));
});
