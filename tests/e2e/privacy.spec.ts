import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { locales } from "../../i18n/locales.generated";
import { readSeedData } from "../../scripts/seed/data";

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
  await page.getByRole("contentinfo").getByRole("link").click();
  await expect(page).toHaveURL(/\/fr\/privacy$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
