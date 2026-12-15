import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { garageRun, inbox, lastLoginPath, signIn, startSignup, submitAccount } from "./garage-support";
import { sql, useOwnIp, WCAG } from "./support";

/** F8 — inscription des garages (registre et e-mails factices : voir garage-support.ts). */
const run = garageRun();
const newEmail = run.newEmail;
const newSiret = run.newSiret;

const garageRow = async (siret: string) =>
  (await sql().query("select status::text, review_reasons::text[] as review_reasons, address, from_registry from garages where registry_id = $1", [siret]))[0];

test.afterAll(async () => run.cleanup());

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
    await page.getByRole("button", { name: "Se déconnecter", exact: true }).click();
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
      await page.getByRole("button", { name: "Se déconnecter", exact: true }).click();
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
