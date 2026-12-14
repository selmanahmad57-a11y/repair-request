import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { adminFixture, seedGarage, signInGarage } from "./fixtures";
import { garageRun, inbox } from "./garage-support";
import { sql, useOwnIp as ownIp, WCAG } from "./support";

/**
 * F9 — vérification manuelle des garages (justificatif, validation, refus) et tableau des indicateurs (§10).
 * Garages à vérifier et compte administrateur préparés en base (inscription et connexion testées ailleurs).
 */
const run = garageRun();
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n");
let admin: Awaited<ReturnType<typeof adminFixture>>;

test.beforeAll(async () => {
  admin = await adminFixture();
});

test.afterAll(async () => {
  await run.cleanup();
  await admin.cleanup();
});

test.beforeEach(async ({ page }) => ownIp(page));

async function adminPage(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await ownIp(page);
  await admin.signIn(page);
  return page;
}

const subjects = async (email: string) => (await inbox(email)).map((message) => message.subject);

test("un garage à vérifier envoie le justificatif demandé, puis l'administration le valide", async ({ page, browser }) => {
  const { id, email } = await seedGarage(run, { status: "pending_review", reviewReasons: ["establishment_inactive"] });
  await signInGarage(page, id);
  await page.goto("/fr/garage");
  await expect(page.getByTestId("proof-request")).toHaveCount(0);

  const reviewer = await adminPage(browser);
  await reviewer.goto("/fr/admin/garages");
  await reviewer.locator(`tr[data-garage="${id}"] a`).click();
  await expect(reviewer.getByTestId("review-status")).toHaveText("En attente de vérification");
  await reviewer.getByTestId("request-proof").click();
  await expect(reviewer.getByTestId("review-notice")).toBeVisible();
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

  await reviewer.reload();
  const link = reviewer.getByTestId("proofs").locator("a").first();
  const href = (await link.getAttribute("href"))!;
  const document = await reviewer.request.get(href);
  expect(document.status()).toBe(200);
  expect(document.headers()["content-type"]).toBe("application/pdf");
  expect(document.headers()["content-security-policy"]).toContain("sandbox");
  expect(Buffer.from(await document.body()).equals(PDF)).toBe(true);
  // Sans session administrateur, le justificatif est introuvable.
  expect((await page.request.get(href)).status()).toBe(404);

  await reviewer.getByTestId("validate-garage").click();
  await expect(reviewer).toHaveURL(/\/fr\/admin\/garages\?done=validated$/);
  await expect(reviewer.locator(`tr[data-garage="${id}"]`)).toHaveCount(0);
  await expect.poll(() => subjects(email)).toContainEqual(expect.stringContaining("est validé"));
  expect((await sql().query("select status, reviewed_at from garages where id = $1", [id]))[0]).toMatchObject({ status: "validated" });

  // Plus aucun justificatif attendu : la section disparaît du tableau de bord.
  await page.reload();
  await expect(page.getByTestId("proof-request")).toHaveCount(0);
});

/** Garage à vérifier, justificatif demandé, qui envoie un PDF depuis son tableau de bord ; renvoie l'id du document. */
async function garageWithProof(browser: Browser) {
  const garage = await seedGarage(run, { status: "pending_review" });
  await sql().query("update garages set proof_requested_at = now() where id = $1", [garage.id]);
  const page = await (await browser.newContext()).newPage();
  await ownIp(page);
  await signInGarage(page, garage.id);
  await page.goto("/fr/garage");
  await page.locator("#proof").setInputFiles({ name: "kbis.pdf", mimeType: "application/pdf", buffer: PDF });
  await page.getByTestId("proof-submit").click();
  await expect(page.getByTestId("proof-result")).toHaveText(/Document reçu/);
  await page.context().close();
  const [document] = await sql().query("select id from garage_documents where garage_id = $1", [garage.id]);
  return { garageId: garage.id, documentId: document!.id as string };
}

test("purge : justificatif supprimé 90 jours après la décision (décision conservée) ou dès la suppression du garage", async ({ page, browser }) => {
  const expired = await garageWithProof(browser);
  const recent = await garageWithProof(browser);
  const deleted = await garageWithProof(browser);
  const db = sql();
  await db.query("update garages set status = 'validated', reviewed_at = now() - interval '91 days', reviewed_by = $2 where id = $1", [expired.garageId, admin.id]);
  await db.query("update garages set status = 'rejected', reviewed_at = now() - interval '10 days', rejection_reason = 'other' where id = $1", [recent.garageId]);
  await db.query("delete from garages where id = $1", [deleted.garageId]);
  // Garage supprimé : la ligne du justificatif reste (sans garage) pour que la purge supprime aussi le fichier.
  expect((await db.query("select garage_id from garage_documents where id = $1", [deleted.documentId]))[0]).toEqual({ garage_id: null });

  const reviewer = await adminPage(browser);
  const href = `/fr/admin/garages/${expired.garageId}/documents/${expired.documentId}`;
  expect((await reviewer.request.get(href)).status()).toBe(200);

  const job = "/api/jobs/purge";
  expect((await page.request.post(job)).status()).toBe(401);
  expect((await page.request.get(job, { headers: { authorization: "Bearer faux" } })).status()).toBe(401);
  const response = await page.request.post(job, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(response.status()).toBe(200);
  expect((await response.json()).garageProofs).toBeGreaterThanOrEqual(2);

  const remaining = (await db.query("select id from garage_documents where id = any($1::uuid[])", [[expired.documentId, recent.documentId, deleted.documentId]])).map(
    (row) => row.id,
  );
  expect(remaining).toEqual([recent.documentId]);
  expect((await reviewer.request.get(href)).status()).toBe(404);
  // La décision de vérification est conservée.
  expect((await db.query("select status, reviewed_at is not null as reviewed, reviewed_by from garages where id = $1", [expired.garageId]))[0]).toEqual({
    status: "validated",
    reviewed: true,
    reviewed_by: admin.id,
  });
});

test("un refus exige un motif, communiqué au garage", async ({ browser }) => {
  const { id, email } = await seedGarage(run, { status: "pending_review", reviewReasons: ["activity_not_allowed"] });

  const reviewer = await adminPage(browser);
  await reviewer.goto(`/fr/admin/garages/${id}`);
  await reviewer.getByTestId("reject-garage").click();
  await expect(reviewer.locator("#reject-error")).toBeVisible();
  await reviewer.locator('input[name=reason][value="activity_not_eligible"]').check();
  await reviewer.getByTestId("reject-garage").click();
  await expect(reviewer).toHaveURL(/\/fr\/admin\/garages\?done=rejected$/);

  await expect.poll(async () => (await inbox(email)).at(-1)?.text ?? "").toContain("activité sans rapport avec la réparation automobile");
  expect((await sql().query("select status, rejection_reason from garages where id = $1", [id]))[0]).toMatchObject({
    status: "rejected",
    rejection_reason: "activity_not_eligible",
  });
});

test("le tableau des indicateurs s'affiche, change de période et reste accessible", async ({ browser }) => {
  const reviewer = await adminPage(browser);
  await reviewer.goto("/fr/admin");
  await reviewer.getByRole("link", { name: "Indicateurs" }).click();
  await expect(reviewer).toHaveURL(/\/fr\/admin\/indicators$/);
  await expect(reviewer.getByTestId("kpi-decision")).toHaveAttribute("data-decision", /^(stop|go|between)$/);
  await expect(reviewer.locator('[aria-current="page"]')).toHaveText("90 derniers jours");
  await reviewer.getByRole("link", { name: "7 derniers jours" }).click();
  await expect(reviewer).toHaveURL(/days=7$/);
  await expect(reviewer.locator('[aria-current="page"]')).toHaveText("7 derniers jours");
  expect((await new AxeBuilder({ page: reviewer }).withTags(WCAG).analyze()).violations).toEqual([]);

  await reviewer.goto("/ar/admin/indicators?days=30");
  await expect(reviewer.locator("html")).toHaveAttribute("dir", "rtl");
  expect((await new AxeBuilder({ page: reviewer }).withTags(WCAG).analyze()).violations).toEqual([]);
});
