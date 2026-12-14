import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { hashPassword } from "../../lib/admin/password";
import { garageRun, inbox, signUpAndSignIn } from "./garage-support";
import { sql, useOwnIp as ownIp, WCAG } from "./support";

/** F9 — vérification manuelle des garages (justificatif, validation, refus) et tableau des indicateurs (§10). */
const letters = (n: number) => Array.from(randomBytes(n), (b) => String.fromCharCode(97 + (b % 26))).join("");
const adminEmail = `admin-review-${letters(8)}@example.test`;
const adminPassword = `${letters(12)}-${letters(12)}`;
const run = garageRun();
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n");

test.beforeAll(async () => {
  await sql().query("insert into admin_users (email, password_hash) values ($1, $2)", [adminEmail, await hashPassword(adminPassword)]);
});

test.afterAll(async () => {
  await run.cleanup();
  await sql().query("delete from admin_users where email = $1", [adminEmail]);
});

test.beforeEach(async ({ page }) => ownIp(page));

async function adminPage(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await ownIp(page);
  await page.goto("/fr/admin/login");
  await page.locator("#email").fill(adminEmail);
  await page.locator("#password").fill(adminPassword);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/\/fr\/admin$/);
  return page;
}

const garageId = async (email: string) => Number((await sql().query("select id from garages where email = $1", [email]))[0]!.id);
const subjects = async (email: string) => (await inbox(email)).map((message) => message.subject);

test("un garage à vérifier envoie le justificatif demandé, puis l'administration le valide", async ({ page, browser }) => {
  test.slow();
  const { email } = await signUpAndSignIn(page, run, "closed");
  const id = await garageId(email);
  await expect(page.getByTestId("proof-request")).toHaveCount(0);

  const admin = await adminPage(browser);
  await admin.goto("/fr/admin/garages");
  await admin.locator(`tr[data-garage="${id}"] a`).click();
  await expect(admin.getByTestId("review-status")).toHaveText("En attente de vérification");
  await admin.getByTestId("request-proof").click();
  await expect(admin.getByTestId("review-notice")).toBeVisible();
  await expect.poll(() => subjects(email)).toContainEqual(expect.stringContaining("Justificatif demandé"));

  // Fichier refusé (ni PDF ni image), puis PDF accepté.
  await page.reload();
  await page.locator("#proof").setInputFiles({ name: "kbis.html", mimeType: "application/pdf", buffer: Buffer.from("<html></html>") });
  await page.getByTestId("proof-submit").click();
  await expect(page.getByTestId("proof-result")).toHaveText(/Format non accepté/);
  await page.locator("#proof").setInputFiles({ name: "kbis.pdf", mimeType: "application/pdf", buffer: PDF });
  await page.getByTestId("proof-submit").click();
  await expect(page.getByTestId("proof-result")).toHaveText(/Document reçu/);
  await expect(page.getByTestId("proof-count")).toBeVisible();

  await admin.reload();
  const link = admin.getByTestId("proofs").locator("a").first();
  const href = (await link.getAttribute("href"))!;
  const document = await admin.request.get(href);
  expect(document.status()).toBe(200);
  expect(document.headers()["content-type"]).toBe("application/pdf");
  expect(document.headers()["content-security-policy"]).toContain("sandbox");
  expect(Buffer.from(await document.body()).equals(PDF)).toBe(true);
  // Sans session administrateur, le justificatif est introuvable.
  expect((await page.request.get(href)).status()).toBe(404);

  await admin.getByTestId("validate-garage").click();
  await expect(admin).toHaveURL(/\/fr\/admin\/garages\?done=validated$/);
  await expect(admin.locator(`tr[data-garage="${id}"]`)).toHaveCount(0);
  await expect.poll(() => subjects(email)).toContainEqual(expect.stringContaining("est validé"));
  expect((await sql().query("select status, reviewed_at from garages where id = $1", [id]))[0]).toMatchObject({ status: "validated" });

  // Plus aucun justificatif attendu : la section disparaît du tableau de bord.
  await page.reload();
  await expect(page.getByTestId("proof-request")).toHaveCount(0);
});

test("un refus exige un motif, communiqué au garage", async ({ page, browser }) => {
  test.slow();
  const { email } = await signUpAndSignIn(page, run, "otherActivity");
  const id = await garageId(email);

  const admin = await adminPage(browser);
  await admin.goto(`/fr/admin/garages/${id}`);
  await admin.getByTestId("reject-garage").click();
  await expect(admin.locator("#reject-error")).toBeVisible();
  await admin.locator('input[name=reason][value="activity_not_eligible"]').check();
  await admin.getByTestId("reject-garage").click();
  await expect(admin).toHaveURL(/\/fr\/admin\/garages\?done=rejected$/);

  await expect.poll(async () => (await inbox(email)).at(-1)?.text ?? "").toContain("activité sans rapport avec la réparation automobile");
  expect((await sql().query("select status, rejection_reason from garages where id = $1", [id]))[0]).toMatchObject({
    status: "rejected",
    rejection_reason: "activity_not_eligible",
  });
});

test("le tableau des indicateurs s'affiche, change de période et reste accessible", async ({ browser }) => {
  const admin = await adminPage(browser);
  await admin.goto("/fr/admin");
  await admin.getByRole("link", { name: "Indicateurs" }).click();
  await expect(admin).toHaveURL(/\/fr\/admin\/indicators$/);
  await expect(admin.getByTestId("kpi-decision")).toHaveAttribute("data-decision", /^(stop|go|between)$/);
  await expect(admin.locator('[aria-current="page"]')).toHaveText("90 derniers jours");
  await admin.getByRole("link", { name: "7 derniers jours" }).click();
  await expect(admin).toHaveURL(/days=7$/);
  await expect(admin.locator('[aria-current="page"]')).toHaveText("7 derniers jours");
  expect((await new AxeBuilder({ page: admin }).withTags(WCAG).analyze()).violations).toEqual([]);

  await admin.goto("/ar/admin/indicators?days=30");
  await expect(admin.locator("html")).toHaveAttribute("dir", "rtl");
  expect((await new AxeBuilder({ page: admin }).withTags(WCAG).analyze()).violations).toEqual([]);
});
