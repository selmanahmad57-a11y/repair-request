import { randomInt } from "node:crypto";
import { garageRun } from "./garage-support";
import { seedGarage } from "./fixtures";
import { chooseCatalogItem, trackRequests, useOwnIp } from "./support";
import { expect, test } from "./test";

/**
 * F1 → F4 — parcours complet d'une demande, uniquement à l'écran (seul le garage destinataire est préparé en base) :
 * véhicule › pannes › lieu › garages › coordonnées › envoi. Comme tous les tests e2e, il échoue sur toute erreur de
 * console ou violation de CSP (./test).
 *
 * Lancé deux fois en CI : sur le build de production (pnpm test:e2e) et sur le serveur de développement
 * (pnpm test:e2e:dev), dont la CSP est assouplie : un réglage qui bloquerait le JavaScript ou les styles en
 * développement est ainsi détecté.
 */
const run = garageRun();
const requests = trackRequests();

test.afterAll(async () => {
  await requests.cleanup();
  await run.cleanup();
});

test("demande complète, du véhicule à l'envoi", async ({ page }) => {
  const garage = await seedGarage(run);
  await useOwnIp(page);

  // Véhicule : recherche, suggestion, puis création de la demande.
  await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
  await page.locator(".vehicle-search__result").first().click();
  await expect(page.getByRole("heading", { name: "Votre véhicule", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continuer ma demande" }).click();
  const token = await requests.tokenFrom(page);

  // Page de la demande : première étape.
  await page.getByTestId("journey-steps").getByRole("link").first().click();
  await expect(page).toHaveURL(new RegExp(`/fr/request/${token}/repair$`));

  // Pannes (le bouton n'est actif qu'une fois la page interactive).
  await chooseCatalogItem(page, garage.item);
  await page.getByTestId("issues-submit").click();
  await expect(page).toHaveURL(new RegExp(`/fr/request/${token}/location$`));

  // Lieu (géocodage factice).
  await page.locator("#city").fill("Angers");
  await page.locator("form button[type=submit]").first().click();
  await expect(page).toHaveURL(new RegExp(`/fr/request/${token}/garages$`));

  // Garages : seulement celui du test.
  for (const checked of await page.locator("input[name=garage]:checked").all()) await checked.uncheck();
  await page.locator(`[data-garage="${garage.slug}"] input[name=garage]`).check();
  await page.getByTestId("garages-submit").click();
  await expect(page).toHaveURL(new RegExp(`/fr/request/${token}/contact$`));

  // Coordonnées et envoi.
  await page.locator("#name").fill("Ana");
  await page.locator("#email").fill(`client-${randomInt(1e9)}@client.example.test`);
  await page.locator("#terms").check();
  await page.getByTestId("send-request").click();
  await expect(page).toHaveURL(new RegExp(`/fr/request/${token}\\?sent=1$`));
  await expect(page.getByTestId("request-sent")).toBeVisible();
});
