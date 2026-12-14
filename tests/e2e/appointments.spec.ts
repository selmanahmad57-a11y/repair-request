import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { garageRun, inbox } from "./garage-support";
import { parisSlot, seedQuote, seedSentRequest } from "./fixtures";
import { readyGarage } from "./journey-support";
import { sql, trackRequests, useOwnIp as ownIp, WCAG } from "./support";

/**
 * F6, F7 (S16) — rendez-vous : le client choisit un devis et un créneau ; confirmation, rappel (tâche planifiée) et
 * annulations des deux côtés, avec motif ; chaque partie est prévenue dans sa langue.
 */
const run = garageRun();
const requests = trackRequests();

test.beforeEach(async ({ page }) => ownIp(page));
test.afterAll(async () => {
  await requests.cleanup();
  await run.cleanup();
});

const axe = async (page: Page) => expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
/** Navigateur du client (sans la session du garage). */
const clientPage = async (browser: Browser) => {
  const client = await (await browser.newContext()).newPage();
  await ownIp(client);
  return client;
};
const subjects = async (email: string) => (await inbox(email)).map((message) => message.subject);

test.describe("Rendez-vous (F6)", () => {
  test("choix du créneau, confirmation, rappel, annulation par le client", async ({ page, browser }) => {
    const garage = await readyGarage(page, run);
    const { token, email, requestId } = await seedSentRequest(garage, requests, "fr");
    await seedQuote(garage, requestId, 120, [parisSlot(3, 9), parisSlot(4, 15, 30)]);
    const client = await clientPage(browser);

    // Choix sans créneau : erreur ; puis le second créneau.
    await client.goto(`/fr/request/${token}`);
    const form = client.getByTestId("choose-form");
    await form.getByTestId("choose-submit").click();
    await expect(client.getByTestId("choice-error")).toBeVisible();
    await axe(client);
    await client.getByTestId("choose-form").locator("input[name=slot]").nth(1).check();
    await client.getByTestId("choose-submit").click();
    await expect(client.getByTestId("appointment-confirmed-notice")).toBeVisible();
    await expect(client.getByTestId("request-status")).toHaveText("Rendez-vous confirmé");
    await expect(client.getByTestId("appointment-date")).toContainText("15:30");
    await expect(client.getByTestId("choose-form")).toHaveCount(0);
    await axe(client);

    // Les deux parties sont prévenues ; le garage voit le rendez-vous.
    await expect.poll(() => subjects(email)).toContain(`Rendez-vous confirmé chez ${garage.name}`);
    await expect.poll(async () => (await subjects(garage.email)).some((s) => s.startsWith("Rendez-vous confirmé le"))).toBe(true);
    await page.goto(`/fr/garage/requests/${requestId}`);
    await expect(page.getByTestId("garage-appointment")).toHaveAttribute("data-status", "confirmed");
    await expect(page.getByTestId("garage-appointment-date")).toContainText("15:30");

    // Rappel : tâche planifiée protégée par CRON_SECRET ; un seul rappel par rendez-vous.
    const job = "/api/jobs/appointment-reminders";
    expect((await page.request.post(job)).status()).toBe(401);
    await sql().query("update appointments set starts_at = now() + interval '2 hours' where request_id = $1", [requestId]);
    const auth = { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } };
    const first = await page.request.post(job, auth);
    expect(first.status()).toBe(200);
    expect((await first.json()).reminded).toBeGreaterThanOrEqual(1);
    await expect.poll(() => subjects(email)).toContain(`Rappel : rendez-vous chez ${garage.name}`);
    await expect.poll(async () => (await subjects(garage.email)).filter((s) => s.startsWith("Rappel")).length).toBe(1);
    await page.request.post(job, auth);
    expect((await subjects(email)).filter((s) => s.startsWith("Rappel")).length).toBe(1);

    // Annulation par le client : motif obligatoire, garage prévenu avec le motif.
    await client.goto(`/fr/request/${token}`);
    await client.getByTestId("cancel-submit").click();
    await expect(client.locator("#cancel-error")).toBeVisible();
    await client.getByRole("radio", { name: "J'ai trouvé une autre solution" }).check();
    await client.getByTestId("cancel-submit").click();
    await expect(client.getByTestId("appointment-cancelled-notice")).toBeVisible();
    await expect(client.getByTestId("request-status")).toHaveText("Annulée");
    await expect(client.getByTestId("cancelled-appointments")).toContainText("annulé par vous (J'ai trouvé une autre solution)");
    await expect.poll(async () => (await inbox(garage.email)).find((m) => m.subject.includes("annulé"))?.text ?? "").toContain(
      "J'ai trouvé une autre solution",
    );
    await page.goto(`/fr/garage/requests/${requestId}`);
    await expect(page.getByTestId("garage-appointment-cancelled")).toContainText("Le client a annulé");
    await client.context().close();
  });

  test("annulation par le garage : le client est prévenu et ne peut plus choisir ce devis", async ({ page, browser }) => {
    const garage = await readyGarage(page, run);
    const { token, email, requestId } = await seedSentRequest(garage, requests, "en");
    await seedQuote(garage, requestId, 80, [parisSlot(5, 10)]);
    const client = await clientPage(browser);
    await client.goto(`/en/request/${token}`);
    await client.getByTestId("choose-form").locator("input[name=slot]").first().check();
    await client.getByTestId("choose-submit").click();
    await expect(client.getByTestId("request-status")).toHaveText("Appointment confirmed");

    await page.goto(`/fr/garage/requests/${requestId}`);
    await page.getByRole("radio", { name: "Problème de pièces" }).check();
    await page.getByTestId("cancel-submit").click();
    await expect(page.getByTestId("appointment-cancelled-notice")).toBeVisible();
    await expect(page.getByTestId("garage-appointment-cancelled")).toContainText("Vous avez annulé");
    await axe(page);

    // Client anglophone : e-mail dans sa langue, avec le motif traduit ; devis retiré.
    await expect.poll(() => subjects(email)).toContain(`Appointment cancelled by ${garage.name}`);
    const mail = (await inbox(email)).find((m) => m.subject.startsWith("Appointment cancelled"))!;
    expect(mail.text).toContain("Parts problem");
    await client.goto(`/en/request/${token}`);
    await expect(client.getByTestId("request-status")).toHaveText("Answered");
    await expect(client.getByTestId("quote-withdrawn")).toBeVisible();
    await expect(client.getByTestId("choose-form")).toHaveCount(0);
    await client.goto(`/ar/request/${token}`);
    await axe(client);
    const [counts] = await sql().query(
      "select count(*)::int as n from appointments where garage_id = $1 and status = 'cancelled' and cancelled_by = 'garage'",
      [garage.id],
    );
    expect(counts?.n).toBe(1);
    await client.context().close();
  });
});
