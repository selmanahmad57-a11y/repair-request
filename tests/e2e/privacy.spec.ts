import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { locales } from "../../i18n/locales.generated";
import { readSeedData } from "../../scripts/seed/data";
import { seedDraftRequest, seedGarage } from "./fixtures";
import { garageRun } from "./garage-support";
import { trackRequests } from "./support";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const settings = new Map(readSeedData().settings.map((s) => [s.key, s.value]));

for (const locale of locales) {
  test(`politique de confidentialité en « ${locale} » : durées des paramètres, projet signalé, accessibilité`, async ({ page }) => {
    await page.goto(`/${locale}/privacy`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Tant que la politique n'est pas relue (legal.privacy_policy_reviewed), elle s'annonce comme un projet.
    await expect(page.getByTestId("privacy-draft")).toBeVisible();

    // Chaque durée affichée vient des paramètres appliqués par la purge.
    const retention = page.getByTestId("privacy-retention");
    for (const key of ["retention.unfinished_request_months", "retention.plate_days_after_appointment", "retention.garage_proof_days_after_review", "retention.search_miss_days"]) {
      const value = new Intl.NumberFormat(locale).format(Number(settings.get(key)));
      await expect(retention).toContainText(value);
    }

    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });
}

test("le pied de page mène à la politique de confidentialité", async ({ page }) => {
  await page.goto("/fr");
  await page.getByRole("contentinfo").getByRole("link", { name: "Politique de confidentialité" }).click();
  await expect(page).toHaveURL(/\/fr\/privacy$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

for (const locale of locales) {
  test(`conditions d'utilisation en « ${locale} » : projet affiché depuis docs/juriste, bandeau, accessibilité`, async ({ page }) => {
    await page.goto(`/${locale}/terms`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("terms-draft")).toBeVisible();
    const text = page.getByTestId("terms-text");
    await expect(text).toHaveAttribute("lang", "fr");
    await expect(text.getByRole("heading", { name: "G3. Devis ferme" })).toBeVisible();
    await expect(text).toContainText("Le devis engage le garage qui l'envoie.");
    await expect(page.getByTestId("terms-language")).toHaveCount(locale === "fr" ? 0 : 1);
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });
}

test("la case d'acceptation de la demande et le pied de page mènent aux conditions d'utilisation", async ({ page }) => {
  const run = garageRun();
  const requests = trackRequests();
  try {
    const draft = await seedDraftRequest(await seedGarage(run, { profile: "general" }), requests);
    await page.goto(`/fr/request/${draft.token}/contact`);
    const terms = page.getByRole("link", { name: "Lire les conditions d'utilisation (nouvel onglet)" });
    await expect(terms).toHaveAttribute("href", "/fr/terms");
    await expect(terms).toHaveAttribute("target", "_blank");
    await page.getByRole("contentinfo").getByRole("link", { name: "Conditions d'utilisation" }).click();
    await expect(page).toHaveURL(/\/fr\/terms$/);
  } finally {
    await requests.cleanup();
    await run.cleanup();
  }
});
