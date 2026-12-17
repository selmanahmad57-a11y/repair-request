import { randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./test";
import { garageRun, inbox } from "./garage-support";
import { seedGarage, seedSentRequest } from "./fixtures";
import { readyGarage } from "./journey-support";
import { chooseCatalogItem, sha256, sql, trackRequests, useOwnIp, WCAG } from "./support";

/**
 * F4 (S14) — parcours de la demande : pannes → lieu → garages → coordonnées → envoi ; notifications (F7) ;
 * demande reçue côté garage ; suivi et expiration côté client. IA, géocodage et e-mails : services factices.
 */
const run = garageRun();
const requests = trackRequests();

test.beforeEach(async ({ page }) => useOwnIp(page));
test.afterAll(async () => {
  await requests.cleanup();
  await run.cleanup();
});

const axe = async (page: Page) => expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

/** Demande Clio IV diesel (voiture) jusqu'à la page du catalogue de pannes. */
async function startRequest(page: Page): Promise<string> {
  await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
  await page.locator(".vehicle-search__result").first().click();
  // Le bouton existe avant le choix : attendre que le véhicule soit appliqué.
  await expect(page.getByTestId("vehicle-selection")).toBeVisible();
  await page.getByRole("button", { name: "Continuer ma demande" }).click();
  const token = await requests.tokenFrom(page);
  await expect(page.getByTestId("journey-steps").locator("li")).toHaveCount(4);
  return token;
}

/** Étape 1 : la prestation du garage, dans le thème replié de son système (ouvert comme le ferait le client). */
async function chooseIssue(page: Page, token: string, item: string) {
  await chooseCatalogItem(page, item);
  await page.getByTestId("issues-submit").click();
  await expect(page).toHaveURL(new RegExp(`/fr/request/${token}/location$`));
}

/** Étape 2 : Angers (géocodage factice). */
async function chooseAngers(page: Page, token: string) {
  await page.locator("#city").fill("Angers");
  await page.locator("form button[type=submit]").first().click();
  await expect(page).toHaveURL(new RegExp(`/fr/request/${token}/garages$`));
}

test.describe("Parcours de la demande (F4, F7)", () => {
  test("étapes 1 et 2 : pannes et lieu, erreurs, position arrondie", async ({ page }) => {
    const garage = await seedGarage(run);
    const token = await startRequest(page);
    await page.goto(`/fr/request/${token}/location`);
    await expect(page).toHaveURL(new RegExp(`/fr/request/${token}$`));

    // Étape 1 : rien de coché → bouton désactivé (le refus côté serveur est affiché par ?error=) ; puis la prestation
    // du garage.
    await page.goto(`/fr/request/${token}/repair`);
    await expect(page.getByTestId("issues-submit")).toBeDisabled();
    await page.goto(`/fr/request/${token}/repair?error=required`);
    await expect(page.getByTestId("issues-error")).toHaveText("Cochez au moins une panne.");
    await chooseIssue(page, token, garage.item);
    await axe(page);

    // Étape 2 : ville introuvable, puis Angers (géocodage factice), position arrondie.
    await page.locator("#city").fill("Ville introuvable");
    await page.locator("form button[type=submit]").first().click();
    await expect(page.locator("#city-error")).toBeVisible();
    await expect(page.locator("#city")).toHaveValue("Ville introuvable");
    await chooseAngers(page, token);
    const [located] = await sql().query("select latitude, longitude from requests where access_token_hash = $1", [sha256(token)]);
    expect(located).toMatchObject({ latitude: 47.47, longitude: -0.55 });
  });

  test("étapes 3 et 4 : garages et coordonnées, envoi, e-mails au client et au garage", async ({ page, browser }) => {
    const garage = await readyGarage(page, run);

    // Le client, dans un autre navigateur (sans la session du garage).
    const client = await (await browser.newContext()).newPage();
    await useOwnIp(client);
    const token = await startRequest(client);
    await client.goto(`/fr/request/${token}/repair`);
    await chooseIssue(client, token, garage.item);
    await chooseAngers(client, token);

    // Étape 3 : le garage est proposé ; rien de coché → erreur ; puis ce garage seul.
    const choice = client.locator(`[data-garage="${garage.slug}"]`);
    await expect(choice).toBeVisible();
    await expect(choice.getByTestId("coverage")).toHaveText("Couvre les travaux demandés");
    await axe(client);
    for (const box of await client.locator("input[name=garage]:checked").all()) await box.uncheck();
    await client.getByTestId("garages-submit").click();
    await expect(client.locator("#garages-error")).toBeVisible();
    await choice.locator("input[name=garage]").check();
    await client.getByTestId("garages-submit").click();
    await expect(client).toHaveURL(new RegExp(`/fr/request/${token}/contact$`));

    // Étape 4 : erreurs conservant la saisie, puis envoi.
    const customerEmail = `client-${randomInt(1e9)}@client.example.test`;
    await client.locator("#name").fill("Ana");
    await client.locator("#phone").fill("12");
    await client.getByTestId("send-request").click();
    await expect(client.getByTestId("contact-error")).toBeVisible();
    await expect(client.locator("#phone-error")).toBeVisible();
    await expect(client.locator("#terms")).toHaveAttribute("aria-invalid", "true");
    await expect(client.locator("#name")).toHaveValue("Ana");
    await axe(client);
    await client.locator("#phone").fill("06 12 34 56 78");
    await client.locator("#email").fill(customerEmail);
    await client.locator("#availability").fill("Le samedi matin");
    await client.locator("#terms").check();
    await client.getByTestId("send-request").click();
    await expect(client).toHaveURL(new RegExp(`/fr/request/${token}\\?sent=1$`));
    await expect(client.getByTestId("request-sent")).toBeVisible();
    await expect(client.getByTestId("request-status")).toHaveText("Envoyée, en attente de réponses");
    await expect(client.getByTestId("recipients")).toContainText("En attente de réponse");
    await axe(client);

    const [sent] = await sql().query(
      `select r.id, r.status::text as status, r.expires_at > now() as open, c.phone, c.email
         from requests r join customers c on c.request_id = r.id where r.access_token_hash = $1`,
      [sha256(token)],
    );
    expect(sent).toMatchObject({ status: "sent", open: true, phone: "+33612345678", email: customerEmail });

    // E-mails (envoyés après la réponse) : au garage, avec le lien de la demande ; au client, avec son lien de suivi.
    await expect.poll(async () => (await inbox(customerEmail)).length).toBe(1);
    const [customerMail] = await inbox(customerEmail);
    expect(customerMail!.subject).toBe("Votre demande de devis est envoyée");
    expect(customerMail!.text).toContain(`/fr/request/${token}`);
    await expect.poll(async () => (await inbox(garage.email)).filter((m) => m.subject.startsWith("Nouvelle demande")).length).toBe(1);
    const garageMail = (await inbox(garage.email)).find((m) => m.subject.startsWith("Nouvelle demande"))!;
    expect(garageMail.text).not.toContain("Ana");
    const link = /https?:\/\/\S+\/garage\/requests\/[0-9a-f-]{36}/.exec(garageMail.text)?.[0];
    expect(link).toMatch(new RegExp(`/fr/garage/requests/${sent!.id}$`));

    await client.context().close();
  });

  test("demande reçue côté garage : liste, détail avec les coordonnées du client, arabe (RTL)", async ({ page }) => {
    const garage = await readyGarage(page, run);
    const { requestId } = await seedSentRequest(garage, requests, "fr", { phone: "+33612345678", availability: "Le samedi matin" });
    await page.goto("/fr/garage");
    await page.getByTestId("received-requests-link").click();
    await expect(page.getByTestId("received-requests").locator("li")).toHaveCount(1);
    await axe(page);
    await page.goto(`/fr/garage/requests/${requestId}`);
    await expect(page.getByTestId("received-status")).toHaveText("En attente de réponse");
    await expect(page.getByTestId("received-contact")).toContainText("Ana");
    await expect(page.getByTestId("received-contact")).toContainText("+33612345678");
    await expect(page.getByTestId("received-request")).toContainText("Le samedi matin");
    await axe(page);
    await page.goto("/ar/garage/requests");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await axe(page);
  });

  test("demande envoyée : plus modifiable ; expiration : statut et e-mail au client", async ({ page }) => {
    const garage = await seedGarage(run);
    const { token, email, requestId } = await seedSentRequest(garage, requests, "fr");
    await page.goto(`/fr/request/${token}/garages`);
    await expect(page).toHaveURL(new RegExp(`/fr/request/${token}$`));
    await expect(page.getByTestId("request-status")).toHaveText("Envoyée, en attente de réponses");

    // Expiration (au plus tard à l'ouverture de la demande) : statut, e-mail au client avec son lien de suivi.
    await sql().query("update requests set expires_at = now() - interval '1 minute' where id = $1", [requestId]);
    await page.goto(`/fr/request/${token}`);
    await expect(page.getByTestId("request-status")).toHaveText("Expirée");
    await expect(page.getByTestId("recipients")).toContainText("Pas de réponse");
    await expect.poll(async () => (await inbox(email)).map((m) => m.subject)).toEqual(["Votre demande de devis a expiré"]);
    expect((await inbox(email))[0]!.text).toContain(`/fr/request/${token}`);
  });

  test("aucun garage possible : message et lien pour changer de lieu", async ({ page }) => {
    const token = await startRequest(page);
    await page.goto(`/fr/request/${token}/repair`);
    await page.getByTestId("frequent").locator("label").first().click();
    await page.getByTestId("issues-submit").click();
    await expect(page).toHaveURL(new RegExp(`/fr/request/${token}/location$`));
    // Position loin de tout garage (océan Atlantique), envoyée comme par la géolocalisation.
    await page.evaluate(() => {
      const form = document.querySelector<HTMLFormElement>("form")!;
      for (const [name, value] of [
        ["latitude", "45.123456"],
        ["longitude", "-30.987654"],
      ]) {
        const input = document.createElement("input");
        Object.assign(input, { type: "hidden", name, value });
        form.append(input);
      }
      form.querySelector<HTMLInputElement>("#city")!.value = "";
      form.requestSubmit();
    });
    await expect(page).toHaveURL(new RegExp(`/fr/request/${token}/garages$`));
    await expect(page.getByTestId("no-garage")).toBeVisible();
    await axe(page);
    const [row] = await sql().query("select latitude, longitude from requests where access_token_hash = $1", [sha256(token)]);
    expect(row).toMatchObject({ latitude: 45.12, longitude: -30.99 });
  });

  test("parcours en arabe (RTL) : étapes accessibles", async ({ page }) => {
    await page.goto(`/ar/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
    await page.locator(".vehicle-search__result").first().click();
    // Le bouton existe avant le choix : attendre que le véhicule soit appliqué.
    await expect(page.getByTestId("vehicle-selection")).toBeVisible();
    await page.getByRole("button", { name: "متابعة طلبي" }).click();
    const token = await requests.tokenFrom(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await axe(page);
    await page.goto(`/ar/request/${token}/repair`);
    await page.getByTestId("frequent").locator("label").first().click();
    await page.getByTestId("issues-submit").click();
    await expect(page).toHaveURL(new RegExp(`/ar/request/${token}/location$`));
    await axe(page);
  });
});
