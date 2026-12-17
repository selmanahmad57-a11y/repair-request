import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./test";
import { locales } from "../../i18n/locales.generated";
import { readSeedData } from "../../scripts/seed/data";
import { adminFixture, parisSlot, seedDraftRequest, seedGarage, seedQuote, seedSentRequest, signInGarage } from "./fixtures";
import { garageRun } from "./garage-support";
import { sql, trackRequests, useOwnIp, WCAG } from "./support";

/**
 * Audit d'accessibilité (§9, S18 — WCAG 2.1 AA) : chaque page de la plateforme, dans chaque langue active (arabe en
 * RTL), avec des données préparées en base. Pour chaque page : aucune violation axe (A et AA), langue et sens
 * d'écriture, un seul titre de niveau 1, contenu lisible à 320 px de large sans défilement horizontal (critère 1.4.10).
 * Au clavier : chaque élément atteint par Tab a un indicateur de focus visible (critère 2.4.7).
 * Rapport et vérifications manuelles : docs/audit-accessibilite.md.
 */
const directions = new Map(readSeedData().languages.map((l) => [l.code, l.direction]));
const run = garageRun();
const requests = trackRequests();
// hardcode-ok: largeur du critère WCAG 1.4.10 (contenu sans défilement horizontal à 320 px CSS)
const REFLOW_WIDTH = 320;
// hardcode-ok: hauteur arbitraire de la fenêtre étroite
const REFLOW_HEIGHT = 640;
// hardcode-ok: nombre maximal de tabulations par page (au-delà, la page est jugée parcourue)
const MAX_TABS = 60;

interface Fixture {
  slug: string;
  pendingGarageId: number;
  draftToken: string;
  sentToken: string;
  receivedId: string;
  garageId: number;
  admin: Awaited<ReturnType<typeof adminFixture>>;
  /** Clio IV diesel choisie (page du véhicule avec récapitulatif, plaque et « Changer de véhicule »). */
  vehicle: string;
}
let data: Fixture;

test.describe.configure({ mode: "parallel" });
// Bureau seulement (la largeur de 320 px est vérifiée dans chaque test) : déclaré ici, les données ne sont pas
// préparées pour le projet mobile.
test.skip(({ isMobile }) => isMobile, "audit sur le projet desktop ; 320 px vérifiés dans chaque test");

test.beforeAll(async () => {
  const garage = await seedGarage(run, { profile: "general" });
  const pending = await seedGarage(run, { status: "pending_review", reviewReasons: ["establishment_inactive"] });
  const draft = await seedDraftRequest(garage, requests);
  const sent = await seedSentRequest(garage, requests);
  await seedQuote(garage, sent.requestId, 180, [parisSlot(3, 9), parisSlot(4, 14)]);
  const received = await seedSentRequest(garage, requests);
  const [clio] = await sql().query(
    `select mk.id as make, mo.id as model, g.id as generation from vehicle_generations g
       join vehicle_models mo on mo.id = g.model_id join vehicle_makes mk on mk.id = mo.make_id
      where mk.name = 'Renault' and mo.name = 'Clio' and g.name = 'Clio IV' limit 1`,
  );
  data = {
    vehicle: new URLSearchParams({ make: String(clio?.make), model: String(clio?.model), generation: String(clio?.generation), energy: "diesel" }).toString(),
    slug: garage.slug,
    pendingGarageId: pending.id,
    draftToken: draft.token,
    sentToken: sent.token,
    receivedId: received.requestId,
    garageId: garage.id,
    admin: await adminFixture(),
  };
});

test.afterAll(async () => {
  await data?.admin.cleanup();
  await requests.cleanup();
  await run.cleanup();
});

/** Pages par espace ; chemins sans la langue. */
const GROUPS: Record<string, () => string[]> = {
  public: () => [
    "",
    "/vehicle",
    `/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`,
    `/vehicle?${data.vehicle}`,
    // Cylindrée hors bornes : « Changer de véhicule » ouvert, erreur affichée.
    `/vehicle?${data.vehicle}&displacementCc=1`,
    "/privacy",
    "/sources",
    `/garages/${data.slug}`,
    "/garage/login",
    "/garage/signup",
    "/admin/login",
  ],
  customer: () => [
    `/request/${data.draftToken}/repair`,
    `/request/${data.draftToken}/describe`,
    `/request/${data.draftToken}/location`,
    `/request/${data.draftToken}/garages`,
    `/request/${data.draftToken}/contact`,
    `/request/${data.sentToken}`,
  ],
  garage: () => ["/garage", "/garage/profile", "/garage/requests", `/garage/requests/${data.receivedId}`],
  admin: () => [
    "/admin",
    "/admin/misses",
    "/admin/entries/new?type=item",
    "/admin/garages",
    `/admin/garages/${data.pendingGarageId}`,
    "/admin/indicators",
  ],
};

async function signIn(page: Page, group: string) {
  if (group === "garage") await signInGarage(page, data.garageId);
  if (group === "admin") await data.admin.signIn(page);
}

/**
 * Élément actif : description courte et présence d'un indicateur de focus (contour ou ombre), sur l'élément ou sur le
 * <label> qui l'entoure (cartes cliquables de l'étape « panne » : la carte entière porte le contour).
 */
const focused = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (!element || element === document.body) return null;
    const indicated = (target: Element | null) => {
      if (!target) return false;
      const style = getComputedStyle(target);
      return (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none";
    };
    return {
      name: `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""} « ${(element.textContent ?? "").trim().slice(0, 40)} »`,
      visible: indicated(element) || indicated(element.closest("label")),
    };
  });

for (const locale of locales) {
  for (const group of Object.keys(GROUPS)) {
    test(`WCAG 2.1 AA — ${group}, « ${locale} » : axe, langue, titre, 320 px`, async ({ page }) => {
      // Plusieurs pages balayées par axe dans un même test.
      test.slow();
      await useOwnIp(page);
      await signIn(page, group);
      for (const path of GROUPS[group]!()) {
        const url = `/${locale}${path}`;
        await page.setViewportSize({ width: 1280, height: 800 }); // hardcode-ok: fenêtre de bureau
        const response = await page.goto(url);
        expect(response?.status(), url).toBe(200);
        await expect(page.locator("html"), url).toHaveAttribute("lang", locale);
        await expect(page.locator("html"), url).toHaveAttribute("dir", directions.get(locale) ?? "ltr");
        await expect(page.getByRole("heading", { level: 1 }), url).toHaveCount(1);

        const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
        expect(results.violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), url).toEqual([]);

        await page.setViewportSize({ width: REFLOW_WIDTH, height: REFLOW_HEIGHT });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${url} : défilement horizontal à ${REFLOW_WIDTH} px`).toBeLessThanOrEqual(0);
      }
    });
  }
}

for (const locale of locales) {
  test(`étape « panne », « ${locale} » : accueil, thème ouvert, recherche avec et sans résultat — axe et 320 px`, async ({ page }) => {
    test.slow();
    await useOwnIp(page);
    await page.setViewportSize({ width: REFLOW_WIDTH, height: REFLOW_HEIGHT });
    await page.goto(`/${locale}/request/${data.draftToken}/repair`);
    // La demande préparée a déjà une panne ; on en ajoute une autre, pas encore choisie.
    const chips = page.getByTestId("selection").locator(".chip");
    const before = await chips.count();
    await page.getByTestId("frequent").locator("li:not(:has(input:checked)) label").first().click();
    await expect(chips).toHaveCount(before + 1);
    const term = (await page.getByTestId("frequent").locator(".issue-choice__label").first().textContent()) ?? "";
    const states: [string, () => Promise<void>][] = [
      ["accueil : plus demandés, tuiles des thèmes et sélection", async () => {}],
      [
        "thème ouvert (badge « urgent », alerte de sécurité)",
        async () => {
          await page.getByTestId("theme-brakes").click();
          await expect(page.getByTestId("theme-view")).toBeVisible();
        },
      ],
      [
        "résultats de recherche",
        async () => {
          await page.getByRole("searchbox").fill(term);
          // Première recherche du serveur de test (connexion à la base) : plus lente que les suivantes.
          await expect(page.getByTestId("search-results").locator("li").first()).toBeVisible({ timeout: 15_000 });
        },
      ],
      [
        "recherche sans résultat (carte « Décrivez-le avec vos mots »)",
        async () => {
          await page.getByRole("searchbox").fill("zqxwvbnmzqxw");
          await expect(page.getByTestId("results-title")).toBeVisible();
          await expect(page.getByTestId("search-results")).toHaveCount(0);
        },
      ],
    ];
    for (const [state, prepare] of states) {
      await prepare();
      const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
      expect(results.violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), state).toEqual([]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${state} : défilement horizontal à ${REFLOW_WIDTH} px`).toBeLessThanOrEqual(0);
    }
  });
}

for (const group of Object.keys(GROUPS)) {
  test(`clavier — ${group} : chaque élément atteint par Tab a un focus visible`, async ({ page }) => {
    test.slow();
    await useOwnIp(page);
    await signIn(page, group);
    for (const path of GROUPS[group]!()) {
      await page.goto(`/fr${path}`);
      const seen = new Set<string>();
      for (let tab = 0; tab < MAX_TABS; tab++) {
        await page.keyboard.press("Tab");
        const element = await focused(page);
        if (!element || seen.has(element.name)) break;
        seen.add(element.name);
        expect(element.visible, `/fr${path} : ${element.name} sans indicateur de focus`).toBe(true);
      }
      expect(seen.size, `/fr${path} : aucun élément atteint au clavier`).toBeGreaterThan(0);
    }
  });
}
