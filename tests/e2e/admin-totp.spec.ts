import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./test";
import { hashPassword } from "../../lib/admin/password";
import { base32Decode, generateTotpSecret, hotp, totpCode, totpStep } from "../../lib/admin/totp";
import { readSeedData } from "../../scripts/seed/data";
import { sealTotpSecret } from "./fixtures";
import { sql, useOwnIp, WCAG } from "./support";

/** §9 (S18) — double authentification (TOTP) obligatoire pour les administrateurs. */
const settings = new Map(readSeedData().settings.map((s) => [s.key, s.value]));
const password = `${randomBytes(9).toString("base64url")}-totp`;
const created: string[] = [];

test.afterAll(async () => {
  await sql().query("delete from admin_users where email = any($1::text[])", [created]);
});
test.beforeEach(async ({ page }) => useOwnIp(page));

/** Administrateur jetable ; enrôlé si un secret est donné. */
async function createAdmin(secret?: Buffer): Promise<string> {
  const email = `admin-totp-${randomBytes(6).toString("hex")}@example.test`;
  created.push(email);
  await sql().query("insert into admin_users (email, password_hash, totp_secret, totp_enabled_at) values ($1, $2, $3, $4)", [
    email,
    await hashPassword(password),
    secret ? sealTotpSecret(secret) : null,
    secret ? new Date() : null,
  ]);
  return email;
}

async function enterPassword(page: Page, email: string, locale = "fr") {
  await page.goto(`/${locale}/admin/login`);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/admin/login/totp$`));
}

/** Envoie un code et attend la réponse de l'action serveur (le message d'erreur précédent reste affiché d'ici là). */
async function enterCode(page: Page, code: string) {
  await page.locator("#code").fill(code);
  await Promise.all([
    page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes("/admin/login/totp")),
    page.locator("form.form button[type=submit]").click(),
  ]);
  // Envoi terminé côté interface : tant qu'il est « en cours », un nouvel envoi est ignoré (anti-double envoi).
  // Après un code accepté, la page change : aucun bouton « en cours » ne doit rester.
  await expect(page.locator('form button[aria-busy="true"]')).toHaveCount(0);
}

const sessionCookie = async (page: Page) => (await page.context().cookies()).find((c) => c.name === "admin_session")?.value;

test("premier passage : enrôlement par QR code, mot de passe seul insuffisant, code faux refusé", async ({ page }) => {
  const email = await createAdmin();
  await enterPassword(page, email);
  const pendingToken = await sessionCookie(page);
  expect(pendingToken).toBeTruthy();

  // La session « en attente » n'ouvre pas l'administration.
  await page.goto("/fr/admin");
  await expect(page).toHaveURL(/\/fr\/admin\/login$/);
  await page.goto("/fr/admin/login/totp");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Activer la double authentification");
  await expect(page.getByRole("img", { name: "QR code à scanner avec l'application d'authentification" })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations).toEqual([]);

  // Le QR code reste le même si la page est rechargée.
  const shown = (await page.getByTestId("totp-secret").textContent()) ?? "";
  await page.reload();
  await expect(page.getByTestId("totp-secret")).toHaveText(shown);
  const secret = base32Decode(shown);

  // Code hors de la fenêtre acceptée.
  await enterCode(page, hotp(secret, totpStep(Date.now()) + 5));
  await expect(page.locator("#totp-error")).toHaveText("Code incorrect ou déjà utilisé. Attendez le code suivant et réessayez.");

  await enterCode(page, totpCode(secret, Date.now()));
  await expect(page).toHaveURL(/\/fr\/admin$/);
  // Nouveau jeton après la seconde authentification ; secret chiffré en base, enrôlement enregistré.
  expect(await sessionCookie(page)).not.toBe(pendingToken);
  const [row] = await sql().query("select totp_secret, totp_enabled_at from admin_users where email = $1", [email]);
  expect(row!.totp_enabled_at).not.toBeNull();
  expect(row!.totp_secret).toMatch(/^v1:/);
  expect(row!.totp_secret).not.toContain(shown.replace(/\s/g, ""));
});

test("compte enrôlé, en arabe (RTL) : code seul, jamais de QR ; un code ne sert qu'une fois", async ({ page }) => {
  const secret = generateTotpSecret();
  const email = await createAdmin(secret);
  await enterPassword(page, email, "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByTestId("totp-secret")).toHaveCount(0);
  await expect(page.locator("#code")).toHaveAttribute("dir", "ltr");
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations).toEqual([]);

  const step = totpStep(Date.now());
  const code = hotp(secret, step);
  await enterCode(page, code);
  await expect(page).toHaveURL(/\/ar\/admin$/);

  // Déconnexion, nouvelle connexion : le même code est refusé (anti-rejeu), le suivant est accepté.
  await page.context().clearCookies();
  await enterPassword(page, email, "ar");
  await enterCode(page, code);
  await expect(page.locator("#totp-error")).toBeVisible();
  await enterCode(page, hotp(secret, step + 1));
  await expect(page).toHaveURL(/\/ar\/admin$/);
});

test("trop de codes faux : la limite par compte bloque même le bon code", async ({ page }) => {
  const secret = generateTotpSecret();
  const email = await createAdmin(secret);
  await enterPassword(page, email);
  const limit = Number(settings.get("admin.totp_attempts_limit"));
  const wrong = hotp(secret, totpStep(Date.now()) + 5);
  for (let attempt = 0; attempt < limit; attempt++) {
    await enterCode(page, wrong);
    await expect(page.locator("#totp-error")).toHaveText(/^Code incorrect/);
  }
  await enterCode(page, totpCode(secret, Date.now()));
  await expect(page.locator("#totp-error")).toHaveText(/^Trop de tentatives/);
  await expect(page).toHaveURL(/\/fr\/admin\/login\/totp$/);
});

test("annuler : la session en attente est supprimée", async ({ page }) => {
  const email = await createAdmin(generateTotpSecret());
  await enterPassword(page, email);
  await page.getByRole("button", { name: "Annuler et revenir à la connexion" }).click();
  await expect(page).toHaveURL(/\/fr\/admin\/login$/);
  await page.goto("/fr/admin/login/totp");
  await expect(page).toHaveURL(/\/fr\/admin\/login$/);
});
