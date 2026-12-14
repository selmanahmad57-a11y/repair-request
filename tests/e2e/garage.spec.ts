import { randomBytes, randomInt } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { sql, useOwnIp, WCAG } from "./support";

/**
 * F8 — inscription des garages. Le registre est le serveur factice tests/e2e/mocks/company-registry.mjs (scénario
 * choisi par le 4e chiffre du SIRET) ; les e-mails sont lus dans le dossier NOTIFY_OUTBOX_DIR (adaptateur console).
 */
const run = Array.from(randomBytes(8), (b) => String.fromCharCode(97 + (b % 26))).join("");
const domain = `garage-${run}.example.test`;
let emailCount = 0;
const newEmail = () => `garage-${emailCount++}-${randomInt(1e6)}@${domain}`;
const sirets: string[] = [];

type Scenario = "active" | "closed" | "otherActivity" | "unknown" | "rateLimited";
const SCENARIO_DIGIT: Record<Scenario, string> = { active: "1", closed: "2", otherActivity: "3", unknown: "4", rateLimited: "5" };

/** SIRET valide (clé de Luhn) au préfixe « 999 » + chiffre du scénario, jamais réutilisé. */
function newSiret(scenario: Scenario): string {
  const body = `999${SCENARIO_DIGIT[scenario]}${Array.from({ length: 9 }, () => randomInt(10)).join("")}`;
  const check = Array.from({ length: 10 }, (_, d) => `${body}${d}`).find((candidate) => {
    const sum = [...candidate]
      .reverse()
      .map(Number)
      .map((digit, index) => (index % 2 === 0 ? digit : digit * 2 > 9 ? digit * 2 - 9 : digit * 2))
      .reduce((total, digit) => total + digit, 0);
    return sum % 10 === 0;
  });
  sirets.push(check!);
  return check!;
}

function outboxDir(): string {
  const dir = process.env.NOTIFY_OUTBOX_DIR;
  if (!dir) throw new Error("NOTIFY_OUTBOX_DIR manquante pour les tests e2e");
  return dir;
}

/** Messages reçus par une adresse (dossier de l'adaptateur console), du plus ancien au plus récent. */
async function inbox(email: string): Promise<{ subject: string; text: string; language: string }[]> {
  const files = (await readdir(outboxDir()).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).sort();
  const messages = await Promise.all(files.map(async (f) => JSON.parse(await readFile(path.join(outboxDir(), f), "utf8"))));
  return messages.filter((m) => m.to === email);
}

/** Chemin du dernier lien de connexion reçu (sans l'origine : APP_BASE_URL peut différer du serveur de test). */
async function lastLoginPath(email: string, expectedCount = 1): Promise<string> {
  await expect.poll(async () => (await inbox(email)).length).toBeGreaterThanOrEqual(expectedCount);
  const messages = await inbox(email);
  const url = /https?:\/\/\S+\/garage\/auth\?token=[A-Za-z0-9_-]+/.exec(messages.at(-1)!.text)?.[0];
  expect(url).toBeTruthy();
  const parsed = new URL(url!);
  return `${parsed.pathname}${parsed.search}`;
}

async function startSignup(page: Page, siret: string, locale = "fr") {
  await page.goto(`/${locale}/garage/signup`);
  await page.locator("#siret").fill(siret.replace(/(\d{3})(\d{3})(\d{3})(\d{5})/, "$1 $2 $3 $4"));
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/garage/signup/details\\?siret=${siret}$`));
}

async function submitAccount(page: Page, email: string) {
  await page.locator("#email").fill(email);
  await page.locator("#terms").check();
  await page.locator("form button[type=submit]").click();
}

async function signIn(page: Page, loginPath: string) {
  await page.goto(loginPath);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/\/fr\/garage$/);
}

const garageRow = async (siret: string) =>
  (await sql().query("select status::text, review_reasons::text[] as review_reasons, address, from_registry from garages where registry_id = $1", [siret]))[0];

test.afterAll(async () => {
  const db = sql();
  await db.query("delete from garages where email like $1", [`%@${domain}`]);
  await db.query("delete from company_lookups where registry_id = any($1::text[])", [sirets]);
});

test.beforeEach(async ({ page }) => useOwnIp(page));

test.describe("Inscription garage (F8)", () => {
  test("établissement actif au bon code NAF : validé, lien de connexion, espace garage, déconnexion", async ({ page }) => {
    const siret = newSiret("active");
    const email = newEmail();
    await startSignup(page, siret);
    await expect(page.locator("dl.details")).toContainText("SOCIETE DES ESSAIS");
    await expect(page.locator("dl.details")).toContainText("45.20A");
    await expect(page.getByTestId("pending-notice")).toHaveCount(0);
    await expect(page.locator("#name")).toHaveValue("GARAGE DES ESSAIS");
    await submitAccount(page, email);
    await expect(page).toHaveURL(/\/fr\/garage\/signup\/sent\?status=validated$/);

    const row = await garageRow(siret);
    expect(row).toMatchObject({ status: "validated", review_reasons: [], from_registry: true });
    const [message] = await inbox(email);
    expect(message?.language).toBe("fr");

    const loginPath = await lastLoginPath(email);
    // Ouvrir le lien ne consomme pas le jeton (antivirus de messagerie) : seul le bouton le fait.
    await page.goto(loginPath);
    await page.goto(loginPath);
    await page.locator("form button[type=submit]").click();
    await expect(page).toHaveURL(/\/fr\/garage$/);
    await expect(page.getByTestId("garage-status")).toHaveText("Validée");
    await expect(page.locator("main")).toContainText(siret);

    // Lien à usage unique.
    await page.goto(loginPath);
    await page.locator("form button[type=submit]").click();
    await expect(page).toHaveURL(/\/fr\/garage\/auth\?invalid=1$/);
    await expect(page.locator("main [role=alert]")).toBeVisible();

    // Toujours connecté (la session n'est pas liée au lien), puis déconnexion.
    await page.goto("/fr/garage");
    await page.locator("main form button[type=submit]").click();
    await expect(page).toHaveURL(/\/fr\/garage\/login$/);
    await page.goto("/fr/garage");
    await expect(page).toHaveURL(/\/fr\/garage\/login$/);

    // Même SIRET une seconde fois : déjà inscrit.
    await startSignup(page, siret);
    await expect(page.locator("main [role=alert]")).toBeVisible();
    await expect(page.locator("#email")).toHaveCount(0);
  });

  test("établissement fermé ou code NAF hors liste : à vérifier, connexion possible", async ({ page }) => {
    for (const [scenario, reason] of [
      ["closed", "establishment_inactive"],
      ["otherActivity", "activity_not_allowed"],
    ] as const) {
      const siret = newSiret(scenario);
      const email = newEmail();
      await startSignup(page, siret);
      await expect(page.getByTestId("pending-notice")).toBeVisible();
      await submitAccount(page, email);
      await expect(page).toHaveURL(/\/fr\/garage\/signup\/sent\?status=pending_review$/);
      expect(await garageRow(siret)).toMatchObject({ status: "pending_review", review_reasons: [reason] });

      await signIn(page, await lastLoginPath(email));
      await expect(page.getByTestId("garage-status")).toHaveText("En cours de vérification par notre équipe");
      await expect(page.getByTestId("review-reasons").locator("li")).toHaveCount(1);
      await page.locator("main form button[type=submit]").click();
      await expect(page).toHaveURL(/\/fr\/garage\/login$/);
    }
  });

  test("SIRET absent du registre : adresse saisie, à vérifier", async ({ page }) => {
    const siret = newSiret("unknown");
    const email = newEmail();
    await startSignup(page, siret);
    await expect(page.locator("dl.details")).toHaveCount(0);
    await page.locator("#name").fill("Garage manuel");
    // Adresse obligatoire quand le registre ne la fournit pas.
    for (const id of ["address", "postalCode", "city"]) await expect(page.locator(`#${id}`)).toHaveAttribute("required", "");
    await page.locator("#address").fill("3 rue des Essais");
    await page.locator("#postalCode").fill("49000");
    await page.locator("#city").fill("Angers");
    await submitAccount(page, email);
    await expect(page).toHaveURL(/\/fr\/garage\/signup\/sent\?status=pending_review$/);
    expect(await garageRow(siret)).toMatchObject({
      status: "pending_review",
      review_reasons: ["not_in_registry"],
      address: "3 rue des Essais",
      from_registry: false,
    });
  });

  test("SIRET invalide, registre indisponible, adresse e-mail déjà utilisée", async ({ page }) => {
    await page.goto("/fr/garage/signup");
    await page.locator("#siret").fill("12345678901234");
    await page.locator("form button[type=submit]").click();
    await expect(page.locator("form [role=alert]")).toBeVisible();
    await expect(page.locator("#siret")).toHaveAttribute("aria-invalid", "true");

    // 429 du registre : message, rien en cache, on reste sur l'étape 1.
    const limited = newSiret("rateLimited");
    await page.locator("#siret").fill(limited);
    await page.locator("form button[type=submit]").click();
    await expect(page.locator("form [role=alert]")).toBeVisible();
    await expect(page).toHaveURL(/\/fr\/garage\/signup$/);
    expect(await sql().query("select 1 from company_lookups where registry_id = $1", [limited])).toHaveLength(0);

    const email = newEmail();
    await startSignup(page, newSiret("active"));
    await submitAccount(page, email);
    await expect(page).toHaveURL(/status=validated$/);
    await startSignup(page, newSiret("active"));
    await submitAccount(page, email.toUpperCase());
    await expect(page.locator("form [role=alert]")).toBeVisible();
    await expect(page).toHaveURL(/\/signup\/details/);
  });

  test("demande de lien : même réponse pour une adresse inconnue, limite par IP", async ({ page }) => {
    const email = newEmail();
    await startSignup(page, newSiret("active"));
    await submitAccount(page, email);
    await expect(page).toHaveURL(/status=validated$/);
    await expect.poll(async () => (await inbox(email)).length).toBe(1);

    const request = async (address: string) => {
      await page.goto("/fr/garage/login");
      await page.locator("#email").fill(address);
      await page.locator("form button[type=submit]").click();
    };
    await request(email);
    await expect(page).toHaveURL(/\/fr\/garage\/login\?sent=1$/);
    const known = await page.locator("main").innerText();
    await expect.poll(async () => (await inbox(email)).length).toBe(2);

    const unknown = newEmail();
    await request(unknown);
    await expect(page).toHaveURL(/\/fr\/garage\/login\?sent=1$/);
    expect(await page.locator("main").innerText()).toBe(known);
    expect(await inbox(unknown)).toHaveLength(0);

    // Le nouveau lien remplace l'ancien.
    const latest = await lastLoginPath(email, 2);
    const first = /token=([^&]+)/.exec((await inbox(email))[0]!.text)?.[1];
    await page.goto(`/fr/garage/auth?token=${first}`);
    await page.locator("form button[type=submit]").click();
    await expect(page).toHaveURL(/invalid=1$/);
    await signIn(page, latest);

    // Limite de demandes par IP (garage.login_limit_per_ip, 5 par défaut) : la suivante est refusée.
    const limit = Number((await sql().query("select value from settings where key = 'garage.login_limit_per_ip' and country_code is null"))[0]?.value);
    await useOwnIp(page);
    for (let attempt = 0; attempt < limit; attempt++) {
      await request(unknown);
      await expect(page).toHaveURL(/sent=1$/);
    }
    await request(unknown);
    await expect(page.locator("form [role=alert]")).toBeVisible();
    await expect(page).toHaveURL(/\/fr\/garage\/login$/);
  });

  test("pages privées : non indexées, sans Referer, accessibles (RTL)", async ({ page }) => {
    const response = await page.goto("/fr/garage/signup");
    const headers = response?.headers() ?? {};
    expect(headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["cache-control"]).toContain("no-store");

    await page.goto("/ar/garage/signup");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

    await startSignup(page, newSiret("otherActivity"), "ar");
    await expect(page.getByTestId("pending-notice")).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

    await page.goto("/ar/garage/login");
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  });
});
