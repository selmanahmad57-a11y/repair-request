import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { garageRun, lastLoginPath, signIn, signUpAndSignIn, startSignup, submitAccount } from "./garage-support";
import { sha256, sql, useOwnIp, WCAG, REQUEST_URL } from "./support";

/** F8 (S9) — profil du garage, géocodage, page publique multilingue, partage, « Demander un devis ». */
const run = garageRun();

test.afterAll(async () => run.cleanup());
test.beforeEach(async ({ page }) => useOwnIp(page));

const garageBySiret = async (siret: string) =>
  (
    await sql().query(
      "select id, slug, latitude, longitude, location_source::text as location_source, radius_km from garages where registry_id = $1",
      [siret],
    )
  )[0]!;

const fillHours = async (page: Page, day: number, slot: number, open: string, close: string) => {
  await page.locator(`#hours-${day}-${slot}-open`).fill(open);
  await page.locator(`#hours-${day}-${slot}-close`).fill(close);
};

/**
 * Profil type (complet) : généraliste, diesel et électrique, voitures, lundi avec pause de midi, samedi matin,
 * deux prestations du premier système, anglais et arabe, 25 km.
 */
async function fillProfile(page: Page): Promise<string[]> {
  await page.goto("/fr/garage/profile");
  await page.locator("#kind-general").check();
  for (const energy of ["diesel", "electric"]) await page.locator(`#energies-${energy}`).check();
  await page.locator("#vehicleTypes-car").check();
  await fillHours(page, 1, 0, "08:00", "12:00");
  await fillHours(page, 1, 1, "14:00", "18:30");
  await fillHours(page, 6, 0, "09:00", "12:00");
  const system = page.locator("details.checklist").first();
  await system.locator("summary").click();
  const boxes = system.locator("input[type=checkbox]");
  const labels: string[] = [];
  for (const index of [0, 1]) {
    await boxes.nth(index).check();
    labels.push((await system.locator("label").nth(index).innerText()).trim());
  }
  await page.locator("#language-en").check();
  await page.locator("#language-ar").check();
  await page.locator("#radiusKm").fill("25");
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/\/fr\/garage\/profile\?saved=1$/);
  await expect(page.getByTestId("profile-saved")).toBeVisible();
  return labels;
}

/** Spécialiste injection et turbo, essence et diesel, voitures et utilitaires, marque Renault (sans horaires). */
async function fillSpecialist(page: Page) {
  await page.getByRole("radio", { name: "Spécialiste" }).check();
  await page.locator("#specialties-injection").check();
  await page.locator("#specialties-turbo").check();
  for (const energy of ["petrol", "diesel"]) await page.locator(`#energies-${energy}`).check();
  for (const type of ["car", "van"]) await page.locator(`#vehicleTypes-${type}`).check();
  await page.locator("details.checklist", { hasText: "Marques" }).locator("summary").click();
  await page.getByRole("checkbox", { name: "Renault", exact: true }).check();
  await page.locator("form button[type=submit]").click();
  await expect(page.getByTestId("profile-saved")).toBeVisible();
}

test.describe("Profil et page publique du garage (F8)", () => {
  test("profil jamais enregistré : incomplet, ce qui manque est indiqué, jamais visible des automobilistes", async ({ page }) => {
    const { siret } = await signUpAndSignIn(page, run);
    const { slug } = await garageBySiret(siret);
    await expect(page.getByTestId("garage-status")).toHaveText("Validée");
    await expect(page.getByTestId("profile-incomplete")).toContainText("Complétez votre profil pour recevoir des demandes");
    await expect(page.getByTestId("profile-missing").locator("li")).toHaveText([
      "le type de garage (généraliste ou spécialiste)",
      "les énergies acceptées",
      "les types de véhicules acceptés",
      "les horaires d'ouverture",
    ]);
    await expect(page.getByTestId("public-page-pending")).toContainText("dès que votre profil sera complet");
    await expect(page.locator("#share-url")).toHaveCount(0);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    expect((await page.goto(`/fr/garages/${slug}`))?.status()).toBe(404);
    await page.goto("/ar/garage");
    await expect(page.getByTestId("profile-missing").locator("li")).toHaveCount(4);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  });

  test("inscription : adresse géocodée (Base Adresse Nationale), adresse de la page publique", async ({ page }) => {
    const { siret } = await signUpAndSignIn(page, run);
    const garage = await garageBySiret(siret);
    // Géocodage de l'adresse à l'inscription (service factice : Angers).
    expect(garage).toMatchObject({ location_source: "geocoder", latitude: 47.4739, longitude: -0.5545 });
    expect(garage.slug).toMatch(/^garage-des-essais-angers(-[0-9a-f]{8})?$/);
    await expect(page.getByTestId("garage-location")).toContainText("Base Adresse Nationale");
  });

  test("profil : erreurs conservant la saisie, puis enregistrement ; lien et QR code de la page publique", async ({ page }) => {
    const { siret } = await signUpAndSignIn(page, run);
    await page.goto("/fr/garage/profile");
    await fillHours(page, 2, 0, "12:00", "08:00");
    await page.locator("#radiusKm").fill("500");
    await page.locator("form button[type=submit]").click();
    await expect(page.locator("form [role=alert]")).toBeVisible();
    await expect(page.locator("#hours-2-error")).toBeVisible();
    await expect(page.locator("#radiusKm")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#hours-2-0-open")).toHaveValue("12:00");
    await expect(page.locator("#radiusKm")).toHaveValue("500");
    await expect(page.locator("#kind-error")).toBeVisible();
    await expect(page.locator("#energies-error")).toBeVisible();

    await fillProfile(page);
    await expect(page.locator("#hours-1-1-close")).toHaveValue("18:30");
    await expect(page.locator("#kind-general")).toBeChecked();
    await expect(page.locator("#language-ar")).toBeChecked();
    await expect(page.locator("#radiusKm")).toHaveValue("25");
    const garage = await garageBySiret(siret);
    expect(garage.radius_km).toBe(25);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

    // Profil complet : plus de message, lien et QR code de la page publique.
    await page.goto("/fr/garage");
    await expect(page.getByTestId("profile-incomplete")).toHaveCount(0);
    await expect(page.getByTestId("garage-qr")).toBeVisible();
    await expect(page.locator("#share-url")).toHaveValue(new RegExp(`/garages/${garage.slug}$`));
  });

  test("page publique en français : horaires, prestations, langues, zone, données structurées", async ({ page }) => {
    const { siret } = await signUpAndSignIn(page, run);
    const services = await fillProfile(page);
    const { slug } = await garageBySiret(siret);
    const response = await page.goto(`/fr/garages/${slug}`);
    expect(response?.status()).toBe(200);
    expect(response?.headers()["x-robots-tag"]).toBeUndefined();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("GARAGE DES ESSAIS");
    const hours = page.getByTestId("garage-hours");
    await expect(hours.locator("tr").first()).toContainText("lundi");
    await expect(hours.locator("tr").first()).toContainText("8:00 – 12:00");
    await expect(hours.locator("tr").first()).toContainText("18:30");
    await expect(hours.locator("tr").last()).toContainText("Fermé");
    for (const label of services) await expect(page.locator("main")).toContainText(label);
    await expect(page.getByTestId("garage-languages")).toHaveText(/anglais.*arabe|arabe.*anglais/);
    await expect(page.getByTestId("garage-zone")).toContainText("25 km");
    await expect(page.getByTestId("garage-qr")).toBeVisible();
    const structured = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}");
    expect(structured).toMatchObject({ "@type": "AutoRepair", name: "GARAGE DES ESSAIS", geo: { latitude: 47.4739 } });
    expect(structured.openingHoursSpecification[0]).toMatchObject({ dayOfWeek: "https://schema.org/Monday", opens: "08:00" });
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  });

  test("page publique en anglais et en arabe (RTL) ; lien partagé sans langue", async ({ page }) => {
    const { siret } = await signUpAndSignIn(page, run);
    await fillProfile(page);
    const { slug } = await garageBySiret(siret);
    await page.goto(`/en/garages/${slug}`);
    await expect(page.getByTestId("garage-hours").locator("tr").first()).toContainText("Monday");
    await expect(page.getByTestId("garage-languages")).toContainText("English");
    await page.goto(`/ar/garages/${slug}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByTestId("garage-zone")).toContainText("25");
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    // Lien partagé sans langue : le visiteur arrive dans une langue du site.
    await page.goto(`/garages/${slug}`);
    await expect(page).toHaveURL(new RegExp(`/(fr|en|pt|ar)/garages/${slug}$`));
  });

  test("spécialiste : rien de présélectionné, erreurs, enregistrement des capacités", async ({ page }) => {
    const { siret } = await signUpAndSignIn(page, run);
    await page.goto("/fr/garage/profile");
    // Profil jamais renseigné : rien n'est présélectionné (aucune valeur « tout accepter »).
    await expect(page.getByRole("radio", { name: "Généraliste" })).not.toBeChecked();
    await expect(page.getByRole("radio", { name: "Spécialiste" })).not.toBeChecked();
    await expect(page.locator("input[name=energies]:checked, input[name=vehicleTypes]:checked")).toHaveCount(0);

    // Erreurs : spécialiste sans domaine, aucune énergie, aucun type de véhicule ; la saisie est conservée.
    await page.getByRole("radio", { name: "Spécialiste" }).check();
    await page.locator("#certifications-electrical_qualification").check();
    await page.locator("form button[type=submit]").click();
    await expect(page.locator("#specialties-error")).toBeVisible();
    await expect(page.locator("#energies-error")).toBeVisible();
    await expect(page.locator("#vehicleTypes-error")).toBeVisible();
    await expect(page.getByRole("radio", { name: "Spécialiste" })).toBeChecked();
    await expect(page.locator("#certifications-electrical_qualification")).toBeChecked();

    await fillSpecialist(page);
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    const [row] = await sql().query(
      `select g.kind::text as kind, g.specialties, g.accepted_energies::text[] as energies, g.accepted_vehicle_types,
              g.certifications, (select count(*)::int from garage_brands b where b.garage_id = g.id) as brands
         from garages g where g.registry_id = $1`,
      [siret],
    );
    expect(row).toMatchObject({
      kind: "specialist",
      specialties: ["injection", "turbo"],
      energies: ["petrol", "diesel"],
      accepted_vehicle_types: ["car", "van"],
      certifications: ["electrical_qualification"],
      brands: 1,
    });
  });

  test("spécialiste sans horaires : incomplet ; avec horaires : page publique, certifications « déclarées par le garage »", async ({ page }) => {
    const { siret } = await signUpAndSignIn(page, run);
    await page.goto("/fr/garage/profile");
    await page.locator("#certifications-electrical_qualification").check();
    await fillSpecialist(page);
    const { slug } = await garageBySiret(siret);

    // Enregistré sans horaires : toujours incomplet, seul ce qui manque est indiqué ; page publique masquée.
    await page.goto("/fr/garage");
    await expect(page.getByTestId("profile-missing").locator("li")).toHaveText(["les horaires d'ouverture"]);
    expect((await page.goto(`/fr/garages/${slug}`))?.status()).toBe(404);
    await page.goto("/fr/garage/profile");
    await fillHours(page, 3, 0, "08:30", "17:30");
    await page.locator("form button[type=submit]").click();
    await expect(page.getByTestId("profile-saved")).toBeVisible();

    await page.goto(`/fr/garages/${slug}`);
    await expect(page.getByTestId("garage-kind")).toHaveText("Spécialiste : Injection et Turbo");
    await expect(page.getByTestId("garage-energies")).toHaveText("Essence et Diesel");
    await expect(page.getByTestId("garage-vehicle-types")).toHaveText("Voiture et Utilitaire");
    await expect(page.getByTestId("garage-brands")).toHaveText("Renault");
    await expect(page.getByTestId("garage-certifications")).toContainText("(déclarée par le garage)");
    await page.goto(`/en/garages/${slug}`);
    await expect(page.getByTestId("garage-certifications")).toContainText("(declared by the garage)");
    await page.goto(`/ar/garages/${slug}`);
    await expect(page.getByTestId("garage-certifications")).toContainText("مصرّح بها من الورشة");
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  });

  test("« Demander un devis » : parcours avec le garage choisi, enregistré dans la demande", async ({ page }) => {
    const { siret } = await signUpAndSignIn(page, run);
    const { id, slug } = await garageBySiret(siret);
    // Profil incomplet : pas de page publique, donc pas de « Demander un devis ».
    expect((await page.goto(`/fr/garages/${slug}`))?.status()).toBe(404);
    await fillProfile(page);
    await page.context().clearCookies();

    await page.goto(`/fr/garages/${slug}`);
    await page.getByTestId("request-quote").click();
    await expect(page).toHaveURL(/\/fr\/vehicle$/);
    await expect(page.getByTestId("preferred-garage-banner")).toContainText("GARAGE DES ESSAIS");
    // Retirer le choix.
    await page.getByTestId("preferred-garage-banner").locator("button").click();
    await expect(page.getByTestId("preferred-garage-banner")).toHaveCount(0);

    await page.goto(`/fr/garages/${slug}`);
    await page.getByTestId("request-quote").click();
    await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
    await page.locator(".vehicle-search__result").first().click();
    await expect(page.getByTestId("preferred-garage-banner")).toBeVisible();
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await expect(page).toHaveURL(REQUEST_URL);
    await expect(page.getByTestId("preferred-garage")).toHaveText("GARAGE DES ESSAIS");
    const token = REQUEST_URL.exec(new URL(page.url()).pathname)?.[1] ?? "";
    const [row] = await sql().query("select preferred_garage_id from requests where access_token_hash = $1", [sha256(token)]);
    expect(row?.preferred_garage_id).toBe(id);
    // Choix consommé : la demande suivante part sans garage choisi.
    await page.goto("/fr/vehicle");
    await expect(page.getByTestId("preferred-garage-banner")).toHaveCount(0);
  });

  test("garage à vérifier : pas de page publique ; adresse introuvable : non localisée", async ({ page }) => {
    const { siret } = await signUpAndSignIn(page, run, "closed");
    await expect(page.getByTestId("public-page-pending")).toBeVisible();
    await expect(page.locator("#share-url")).toHaveCount(0);
    const { slug } = await garageBySiret(siret);
    expect((await page.goto(`/fr/garages/${slug}`))?.status()).toBe(404);
    // Le profil reste modifiable en attendant la validation.
    await fillProfile(page);

    // SIRET absent du registre, adresse introuvable par le géocodage : pas de coordonnées.
    const manual = run.newSiret("unknown");
    const email = run.newEmail();
    await page.context().clearCookies();
    await startSignup(page, manual);
    await page.locator("#name").fill("Garage manuel");
    await page.locator("#address").fill("1 chemin introuvable");
    await page.locator("#postalCode").fill("49000");
    await page.locator("#city").fill("Angers");
    await submitAccount(page, email);
    await signIn(page, await lastLoginPath(email));
    await expect(page.getByTestId("garage-location")).toContainText("pas encore localisée");
    expect(await garageBySiret(manual)).toMatchObject({ latitude: null, longitude: null, location_source: null });
  });

  test("pages du garage connecté : accessibles en arabe (RTL)", async ({ page }) => {
    await signUpAndSignIn(page, run);
    await page.goto("/ar/garage");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
    await page.goto("/ar/garage/profile");
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  });
});
