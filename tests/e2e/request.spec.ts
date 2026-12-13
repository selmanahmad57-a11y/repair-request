import AxeBuilder from "@axe-core/playwright";
import { neon } from "@neondatabase/serverless";
import { expect, test, type Page } from "@playwright/test";
import { config as loadEnv } from "dotenv";

loadEnv({ path: [".env.local"], quiet: true });

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const createdIds: string[] = [];

function sql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquante pour les tests e2e");
  return neon(url);
}

/** Choisit « Renault Clio IV diesel » par la recherche. */
async function chooseClio4Diesel(page: Page) {
  await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
  await page.locator(".vehicle-search__result").first().click();
  await expect(page.getByRole("status").getByRole("listitem")).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);
}

function requestIdFrom(page: Page): string {
  const id = new URL(page.url()).pathname.split("/").pop() ?? "";
  createdIds.push(id);
  return id;
}

test.describe("F1 — plaque facultative et création de la demande", () => {
  test.afterAll(async () => {
    // Nettoyage des demandes créées par les tests.
    if (createdIds.length > 0) await sql().query("delete from requests where id = any($1::uuid[])", [createdIds]);
  });

  test("plaque invalide refusée, puis plaque valide chiffrée en base", async ({ page }) => {
    await chooseClio4Diesel(page);
    const plate = page.getByLabel("Plaque d'immatriculation (facultatif)");
    await plate.fill("AB-12-CD");
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "ne correspond pas au format attendu" })).toBeVisible();
    await expect(plate).toHaveAttribute("aria-invalid", "true");
    await expect(plate).toHaveValue("AB-12-CD");

    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);

    await plate.fill("ab-123-cd");
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await expect(page).toHaveURL(/\/fr\/request\/[0-9a-f-]{36}$/);
    const id = requestIdFrom(page);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Votre demande est commencée");
    await expect(page.getByTestId("plate-status")).toHaveText("Enregistrée (chiffrée)");
    await expect(page.locator("body")).not.toContainText("AB-123-CD");

    const [row] = await sql().query("select plate_encrypted, energy from requests where id = $1", [id]);
    expect(row?.energy).toBe("diesel");
    expect(row?.plate_encrypted).toMatch(/^v1:/);
    expect(row?.plate_encrypted).not.toContain("AB-123-CD");
    expect(row?.plate_encrypted).not.toContain("AB123CD");
  });

  test("sans plaque : la demande est créée", async ({ page }) => {
    await chooseClio4Diesel(page);
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await expect(page).toHaveURL(/\/fr\/request\/[0-9a-f-]{36}$/);
    const id = requestIdFrom(page);
    await expect(page.getByTestId("plate-status")).toHaveText("Non renseignée");
    const [row] = await sql().query("select plate_encrypted from requests where id = $1", [id]);
    expect(row?.plate_encrypted).toBeNull();
  });

  test("une demande inconnue renvoie une page 404", async ({ page }) => {
    const unknown = await page.goto("/fr/request/00000000-0000-4000-8000-000000000000");
    expect(unknown?.status()).toBe(404);
    const invalid = await page.goto("/fr/request/pas-un-uuid");
    expect(invalid?.status()).toBe(404);
  });
});
