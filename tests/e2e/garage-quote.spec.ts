import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { garageRun, inbox } from "./garage-support";
import { readyGarage, sendRequest } from "./journey-support";
import { sql, trackRequests, useOwnIp, WCAG } from "./support";

/**
 * F5 (S15) — réponse du garage : devis (prix ferme, pièces, créneaux, règle anti-annulation, commentaire traduit par
 * l'IA factice) ou refus avec motif ; le client voit la réponse et est prévenu (customer.new_quote).
 */
const run = garageRun();
const requests = trackRequests();

test.beforeEach(async ({ page }) => useOwnIp(page));
test.afterAll(async () => {
  await requests.cleanup();
  await run.cleanup();
});

const axe = async (page: Page) => expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

/** Date locale à Paris dans n jours, au format du champ datetime-local. */
function parisDay(days: number, time: string): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(Date.now() + days * 86_400_000), // hardcode-ok: millisecondes par jour
  );
  return `${day}T${time}`;
}

test.describe("Réponse du garage (F5)", () => {
  test("devis : erreurs, règle anti-annulation, envoi ; le client anglophone voit le devis traduit", async ({ page, browser }) => {
    test.slow();
    const garage = await readyGarage(page, run);
    const { client, token, email, requestId } = await sendRequest(browser, {
      garage,
      requests,
      locale: "en",
      description: "My brakes make a squealing noise when I stop",
    });

    // Côté garage : fiche IA de la demande et formulaire de réponse.
    await page.goto(`/fr/garage/requests/${requestId}`);
    await expect(page.getByTestId("garage-sheet")).toContainText("squealing");
    await expect(page.getByTestId("quote-form")).toBeVisible();
    await axe(page);

    // Formulaire vide : erreurs.
    await page.getByTestId("quote-submit").click();
    await expect(page.getByTestId("quote-error")).toBeVisible();
    await expect(page.locator("#price-error")).toBeVisible();
    await expect(page.locator("#parts-error")).toBeVisible();

    // Pièces à commander sous 5 jours, créneau dans 2 jours : refusé (anti-annulation) ; la saisie est conservée.
    await page.locator("#price").fill("450,50");
    await page.getByRole("radio", { name: "À commander" }).check();
    await page.locator("#partsDelay").fill("5");
    await page.locator("#slot-0").fill(parisDay(2, "09:30"));
    await page.locator("#comment").fill("Pièce d'origine, garantie deux ans.");
    await page.getByTestId("quote-submit").click();
    await expect(page.locator("#slot-0-error")).toContainText("Avant l'arrivée des pièces");
    await expect(page.locator("#price")).toHaveValue("450,50");
    await expect(page.locator("#comment")).toHaveValue("Pièce d'origine, garantie deux ans.");
    await axe(page);

    // Créneaux après l'arrivée des pièces : devis envoyé.
    await page.locator("#slot-0").fill(parisDay(7, "09:30"));
    await page.locator("#slot-1").fill(parisDay(8, "14:00"));
    await page.getByTestId("quote-submit").click();
    await expect(page).toHaveURL(new RegExp(`/fr/garage/requests/${requestId}\\?answered=1$`));
    await expect(page.getByTestId("quote-sent")).toBeVisible();
    await expect(page.getByTestId("received-status")).toHaveText("A répondu");
    await expect(page.getByTestId("quote-price")).toContainText("450,50");
    await expect(page.getByTestId("quote-slots").locator("li")).toHaveCount(2);
    await expect(page.getByTestId("quote-form")).toHaveCount(0);

    const [quote] = await sql().query(
      `select q.price_minor, q.currency, q.parts_availability::text as parts, q.parts_delay_days, q.comment_language,
              q.translation_language, q.comment_translation, q.translation_provider, r.status::text as status
         from quotes q join requests r on r.id = q.request_id where q.request_id = $1`,
      [requestId],
    );
    expect(quote).toMatchObject({
      price_minor: 45050,
      currency: "EUR",
      parts: "to_order",
      parts_delay_days: 5,
      comment_language: "fr",
      translation_language: "en",
      comment_translation: "[en] Pièce d'origine, garantie deux ans.",
      translation_provider: "fake",
      status: "answered",
    });

    // Le client est prévenu dans sa langue, et voit le devis traduit (original consultable).
    await expect.poll(async () => (await inbox(email)).filter((m) => m.subject.startsWith("New quote")).length).toBe(1);
    const mail = (await inbox(email)).find((m) => m.subject.startsWith("New quote"))!;
    expect(mail.text).toContain(`/en/request/${token}`);
    await client.goto(`/en/request/${token}`);
    await expect(client.getByTestId("request-status")).toHaveText("Answered");
    const received = client.getByTestId("quotes").locator(`[data-garage="${garage.slug}"]`);
    await expect(received.getByTestId("quote-price")).toContainText("€450.50 incl. VAT");
    await expect(received.getByTestId("quote-price")).toContainText("€375.42 excl. VAT");
    await expect(received.getByTestId("quote-parts")).toHaveText("To be ordered, 5 days lead time");
    await expect(received.getByTestId("quote-comment")).toContainText("[en] Pièce d'origine");
    await expect(received.getByTestId("quote-comment")).toContainText("Automatically translated.");
    await axe(client);
    await client.goto(`/ar/request/${token}`);
    await expect(client.locator("html")).toHaveAttribute("dir", "rtl");
    await axe(client);

    // Une seconde réponse est impossible (formulaire absent ; l'action refuserait).
    await page.goto(`/fr/garage/requests/${requestId}`);
    await expect(page.getByTestId("quote-form")).toHaveCount(0);
    await client.context().close();
  });

  test("refus avec motif ; le client voit le motif", async ({ page, browser }) => {
    // Inscription du garage et parcours complet du client avant le test lui-même.
    test.slow();
    const garage = await readyGarage(page, run);
    const { client, token, requestId } = await sendRequest(browser, { garage, requests, locale: "fr" });
    await page.goto(`/fr/garage/requests/${requestId}`);
    // Pas de défilement horizontal sur mobile (adresse e-mail longue du client dans les détails).
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByTestId("decline-submit").click();
    await expect(page.locator("#decline-error")).toBeVisible();
    await page.getByRole("radio", { name: "Trop loin" }).check();
    await page.getByTestId("decline-submit").click();
    await expect(page).toHaveURL(new RegExp(`/fr/garage/requests/${requestId}\\?declined=1$`));
    await expect(page.getByTestId("decline-reason")).toContainText("Trop loin");
    await expect(page.getByTestId("received-status")).toHaveText("A refusé");
    await axe(page);

    await client.goto(`/fr/request/${token}`);
    await expect(client.getByTestId("request-status")).toHaveText("Envoyée, en attente de réponses");
    await expect(client.getByTestId("recipients")).toContainText("A refusé");
    await expect(client.getByTestId("recipients")).toContainText("Trop loin");
    await client.context().close();
  });

  test("demande expirée : plus de réponse possible", async ({ page, browser }) => {
    // Inscription du garage et parcours complet du client avant le test lui-même.
    test.slow();
    const garage = await readyGarage(page, run);
    const { client, requestId } = await sendRequest(browser, { garage, requests, locale: "fr" });
    await sql().query("update requests set expires_at = now() - interval '1 minute' where id = $1", [requestId]);
    await page.goto(`/fr/garage/requests/${requestId}`);
    await expect(page.getByTestId("quote-form")).toHaveCount(0);
    await expect(page.getByTestId("answer-closed")).toBeVisible();
    // Fichiers de la demande : réservés aux garages destinataires connectés.
    expect((await client.request.get(`/fr/garage/requests/${requestId}/media/00000000-0000-4000-8000-000000000000`)).status()).toBe(404);
    await client.context().close();
  });
});
