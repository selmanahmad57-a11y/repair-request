import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { trackRequests, useOwnIp, WCAG } from "./support";

const requests = trackRequests();

/** Crée une demande (Clio 4 diesel), puis ouvre la description libre depuis le catalogue de pannes. */
async function openDescribe(page: Page) {
  await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
  await page.locator(".vehicle-search__result").first().click();
  await expect(page.getByRole("status").getByRole("listitem")).not.toHaveCount(0);
  await page.getByRole("button", { name: "Continuer ma demande" }).click();
  await requests.tokenFrom(page);
  await page.getByRole("link", { name: "Choisir la panne" }).click();
  await page.getByTestId("describe-link").click();
  await expect(page).toHaveURL(/\/request\/[A-Za-z0-9_-]{43}\/describe$/);
}

async function describeIssue(page: Page, text: string) {
  await page.getByLabel("Que se passe-t-il ?").fill(text);
  await page.getByTestId("describe-submit").click();
}

// Adaptateur IA factice (AI_ADAPTER=fake) : propositions par mots communs avec le catalogue, prix fictifs.
test.describe("F3 — description libre par texte", () => {
  test.beforeEach(async ({ page }) => useOwnIp(page));
  test.afterAll(async () => requests.cleanup());

  test("propositions du catalogue, estimation indicative, alerte sécurité ; données personnelles retirées", async ({ page }) => {
    await openDescribe(page);
    await describeIssue(page, "trop court");
    await expect(page.getByTestId("describe-error")).toContainText("au moins 10 caractères");

    await describeIssue(
      page,
      "Bruit au freinage depuis lundi, sans doute les plaquettes de frein avant. Rappelez-moi au 06 12 34 56 78 ou jean.dupont@exemple.fr, voiture AB-123-CD.",
    );
    const result = page.getByTestId("describe-result");
    await expect(result).toHaveAttribute("data-status", "analyzed");
    await expect(page.getByTestId("safety-alert")).toBeVisible();
    await expect(page.getByTestId("customer-estimate")).toContainText("€");
    await expect(result).toContainText("estimation indicative, pas un diagnostic");

    const proposals = page.getByTestId("proposals");
    await expect(proposals.getByRole("checkbox", { name: /Plaquettes de frein avant/ })).toBeChecked();
    await expect(proposals.getByRole("checkbox", { name: /Bruit au freinage/ })).toBeChecked();
    await expect(proposals).toContainText("correspondance estimée");

    await page.getByText("Voir ce que le garage recevra").click();
    const original = page.getByTestId("sheet-original");
    await expect(original).toContainText("[phone]");
    await expect(original).toContainText("[email]");
    await expect(original).toContainText("[plate]");
    await expect(original).not.toContainText("06 12");
    await expect(original).not.toContainText("dupont");
    await expect(original).not.toContainText("AB-123-CD");
    await expect(page.getByTestId("garage-sheet")).toHaveAttribute("lang", "fr");

    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);

    await proposals.getByRole("checkbox", { name: /Bruit au freinage/ }).uncheck();
    await page.getByTestId("confirm-proposals").click();
    await expect(page.getByTestId("proposals-confirmed")).toBeVisible();
    await expect(proposals.getByRole("checkbox", { name: /Bruit au freinage/ })).not.toBeChecked();
    await expect(proposals.getByRole("checkbox", { name: /Plaquettes de frein avant/ })).toBeChecked();
  });

  test("texte sans rapport ou en arabe : « à préciser » ; IA indisponible : mode dégradé ; plafond par demande", async ({ page }) => {
    await openDescribe(page);
    await describeIssue(page, "صوت غريب يأتي من السيارة عند الصباح");
    await expect(page.getByTestId("describe-result")).toHaveAttribute("data-status", "to_clarify");
    await expect(page.getByTestId("to-clarify")).toBeVisible();
    await expect(page.getByTestId("proposals")).toHaveCount(0);

    await describeIssue(page, "[ia-indisponible] Bruit au freinage à froid");
    await expect(page.getByTestId("describe-result")).toHaveAttribute("data-status", "degraded");
    await expect(page.getByTestId("degraded")).toBeVisible();
    await expect(page.getByTestId("customer-estimate")).toHaveCount(0);

    await describeIssue(page, "[ia-invalide] Bruit au freinage à chaud");
    await expect(page.getByTestId("describe-result")).toHaveAttribute("data-status", "degraded");
    await expect(page.getByTestId("describe-limit")).toBeVisible();
    await expect(page.getByTestId("describe-input")).toHaveCount(0);
  });

  test("RTL : page en arabe, sens d'écriture et accessibilité", async ({ page }) => {
    await openDescribe(page);
    await page.goto(page.url().replace("/fr/", "/ar/"));
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByTestId("describe-input")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });
});
