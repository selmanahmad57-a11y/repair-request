import { randomInt } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";
import { fillProfile, type garageRun, signUpAndSignIn } from "./garage-support";
// useOwnIp n'est pas un hook React (nom hérité) : alias pour la règle react-hooks.
import { sha256, sql, type trackRequests, useOwnIp as ownIp } from "./support";

/** Garage au profil complet à Angers (généraliste diesel, voitures) ; renvoie son id, son e-mail et une prestation. */
export async function readyGarage(page: Page, run: ReturnType<typeof garageRun>) {
  const { siret, email } = await signUpAndSignIn(page, run);
  await fillProfile(page);
  const [garage] = await sql().query(
    `select g.id, g.slug, g.name, i.key as item from garages g
       join garage_services s on s.garage_id = g.id join repair_items i on i.id = s.item_id
      where g.registry_id = $1 order by i.key limit 1`,
    [siret],
  );
  return { id: garage!.id as number, slug: garage!.slug as string, name: garage!.name as string, item: garage!.item as string, email };
}

export type ReadyGarage = Awaited<ReturnType<typeof readyGarage>>;

const CREATE_REQUEST: Record<string, string> = { fr: "Continuer ma demande", en: "Continue my request" };
const DESCRIBE_LABEL: Record<string, string> = { fr: "Que se passe-t-il ?", en: "What is happening?" };

/**
 * Demande Clio IV diesel envoyée à ce garage, par un client dans un autre navigateur (langue `locale`), avec
 * facultativement une description libre (fiche IA, IA factice). Renvoie la page du client, son jeton et son e-mail.
 */
export async function sendRequest(
  browser: Browser,
  options: { garage: ReadyGarage; requests: ReturnType<typeof trackRequests>; locale: "fr" | "en"; description?: string },
) {
  const { garage, requests, locale } = options;
  const client = await (await browser.newContext()).newPage();
  await ownIp(client);
  await client.goto(`/${locale}/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
  await client.locator(".vehicle-search__result").first().click();
  await client.getByRole("button", { name: CREATE_REQUEST[locale] }).click();
  const token = await requests.tokenFrom(client);

  if (options.description) {
    await client.goto(`/${locale}/request/${token}/describe`);
    await client.getByLabel(DESCRIBE_LABEL[locale]!).fill(options.description);
    await client.getByTestId("describe-submit").click();
    await expect(client.getByTestId("describe-result")).toBeVisible();
  }

  await client.goto(`/${locale}/request/${token}/repair`);
  const box = client.locator(`[id="issue-item:${garage.item}"]`);
  await client.locator("details", { has: box }).last().locator("summary").first().click();
  await box.check();
  await client.getByTestId("issues-submit").click();
  await expect(client).toHaveURL(new RegExp(`/${locale}/request/${token}/location$`));
  await client.locator("#city").fill("Angers");
  await client.locator("form button[type=submit]").first().click();
  await expect(client).toHaveURL(new RegExp(`/${locale}/request/${token}/garages$`));
  for (const checked of await client.locator("input[name=garage]:checked").all()) await checked.uncheck();
  await client.locator(`[data-garage="${garage.slug}"] input[name=garage]`).check();
  await client.getByTestId("garages-submit").click();
  await expect(client).toHaveURL(new RegExp(`/${locale}/request/${token}/contact$`));

  const email = `client-${randomInt(1e9)}@client.example.test`;
  await client.locator("#name").fill("Ana");
  await client.locator("#email").fill(email);
  await client.locator("#terms").check();
  await client.getByTestId("send-request").click();
  await expect(client).toHaveURL(new RegExp(`/${locale}/request/${token}\\?sent=1$`));
  const [row] = await sql().query("select id from requests where access_token_hash = $1", [sha256(token)]);
  return { client, token, email, requestId: row!.id as string };
}

/** Date locale à Paris dans n jours, au format du champ datetime-local. */
export function parisDay(days: number, time: string): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(Date.now() + days * 86_400_000), // hardcode-ok: millisecondes par jour
  );
  return `${day}T${time}`;
}

/** Devis du garage connecté : prix, pièces disponibles, créneaux (heure locale de Paris). */
export async function answerWithQuote(page: Page, requestId: string, price: string, slots: string[]) {
  await page.goto(`/fr/garage/requests/${requestId}`);
  await page.locator("#price").fill(price);
  await page.locator("input[name=parts][value=available]").check();
  for (const [index, slot] of slots.entries()) await page.locator(`#slot-${index}`).fill(slot);
  await page.getByTestId("quote-submit").click();
  await expect(page).toHaveURL(new RegExp(`/fr/garage/requests/${requestId}\\?answered=1$`));
}
