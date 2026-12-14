import { randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fillProfile, garageRun, inbox, signUpAndSignIn } from "./garage-support";
import { sha256, sql, trackRequests, useOwnIp, WCAG } from "./support";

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

/** Garage au profil complet à Angers (généraliste diesel, voitures) ; renvoie son id, son e-mail et une prestation. */
async function readyGarage(page: Page) {
  const { siret, email } = await signUpAndSignIn(page, run);
  await fillProfile(page);
  const [garage] = await sql().query(
    `select g.id, g.slug, i.key as item from garages g
       join garage_services s on s.garage_id = g.id join repair_items i on i.id = s.item_id
      where g.registry_id = $1 order by i.key limit 1`,
    [siret],
  );
  return { id: garage!.id as number, slug: garage!.slug as string, item: garage!.item as string, email };
}

/** Demande Clio IV diesel (voiture) jusqu'à la page du catalogue de pannes. */
async function startRequest(page: Page): Promise<string> {
  await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
  await page.locator(".vehicle-search__result").first().click();
  await page.getByRole("button", { name: "Continuer ma demande" }).click();
  const token = await requests.tokenFrom(page);
  await expect(page.getByTestId("journey-steps").locator("li")).toHaveCount(4);
  return token;
}

test.describe("Parcours de la demande (F4, F7)", () => {
  test("pannes, lieu, garages, coordonnées : envoi, e-mails, demande reçue par le garage, suivi", async ({ page, browser }) => {
    test.slow();
    const garage = await readyGarage(page);

    // Le client, dans un autre navigateur (sans la session du garage).
    const client = await (await browser.newContext()).newPage();
    await useOwnIp(client);
    const token = await startRequest(client);
    await client.goto(`/fr/request/${token}/location`);
    await expect(client).toHaveURL(new RegExp(`/fr/request/${token}$`));

    // Étape 1 : rien de coché → erreur ; puis la prestation du garage.
    await client.goto(`/fr/request/${token}/repair`);
    await client.getByTestId("issues-submit").click();
    await expect(client.getByTestId("issues-error")).toBeVisible();
    const box = client.locator(`[id="issue-item:${garage.item}"]`);
    // La prestation est dans la section repliée de son système : on l'ouvre comme le ferait le client.
    await client.locator("details", { has: box }).last().locator("summary").first().click();
    await box.check();
    await client.getByTestId("issues-submit").click();
    await expect(client).toHaveURL(new RegExp(`/fr/request/${token}/location$`));
    await axe(client);

    // Étape 2 : ville introuvable, puis Angers (géocodage factice), position arrondie.
    await client.locator("#city").fill("Ville introuvable");
    await client.locator("form button[type=submit]").first().click();
    await expect(client.locator("#city-error")).toBeVisible();
    await expect(client.locator("#city")).toHaveValue("Ville introuvable");
    await client.locator("#city").fill("Angers");
    await client.locator("form button[type=submit]").first().click();
    await expect(client).toHaveURL(new RegExp(`/fr/request/${token}/garages$`));
    const [located] = await sql().query("select latitude, longitude from requests where access_token_hash = $1", [sha256(token)]);
    expect(located).toMatchObject({ latitude: 47.47, longitude: -0.55 });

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
    expect(link).toBeTruthy();

    // Côté garage : liste, puis détail avec les coordonnées du client.
    await page.goto("/fr/garage");
    await page.getByTestId("received-requests-link").click();
    await expect(page.getByTestId("received-requests").locator("li")).toHaveCount(1);
    await axe(page);
    await page.goto(new URL(link!).pathname);
    await expect(page.getByTestId("received-status")).toHaveText("En attente de réponse");
    await expect(page.getByTestId("received-contact")).toContainText("Ana");
    await expect(page.getByTestId("received-contact")).toContainText("+33612345678");
    await expect(page.getByTestId("received-request")).toContainText("Le samedi matin");
    await axe(page);
    await page.goto("/ar/garage/requests");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await axe(page);

    // Une demande envoyée ne se modifie plus.
    await client.goto(`/fr/request/${token}/garages`);
    await expect(client).toHaveURL(new RegExp(`/fr/request/${token}$`));

    // Expiration (au plus tard à l'ouverture de la demande) : statut, e-mail au client.
    await sql().query("update requests set expires_at = now() - interval '1 minute' where id = $1", [sent!.id]);
    await client.goto(`/fr/request/${token}`);
    await expect(client.getByTestId("request-status")).toHaveText("Expirée");
    await expect(client.getByTestId("recipients")).toContainText("Pas de réponse");
    await expect.poll(async () => (await inbox(customerEmail)).length).toBe(2);
    expect((await inbox(customerEmail))[1]!.subject).toBe("Votre demande de devis a expiré");
    await client.context().close();
  });

  test("aucun garage possible : message et lien pour changer de lieu", async ({ page }) => {
    const token = await startRequest(page);
    await page.goto(`/fr/request/${token}/repair`);
    await page.locator("input[name=issue]").first().check();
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
    await page.getByRole("button", { name: "متابعة طلبي" }).click();
    const token = await requests.tokenFrom(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await axe(page);
    await page.goto(`/ar/request/${token}/repair`);
    await page.locator("input[name=issue]").first().check();
    await page.getByTestId("issues-submit").click();
    await expect(page).toHaveURL(new RegExp(`/ar/request/${token}/location$`));
    await axe(page);
  });
});
