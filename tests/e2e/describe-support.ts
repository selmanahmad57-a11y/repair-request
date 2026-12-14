import { expect, type Page } from "@playwright/test";
import type { trackRequests } from "./support";

/** Crée une demande (Clio 4 diesel), puis ouvre la description libre depuis le catalogue de pannes. */
export async function openDescribe(page: Page, requests: ReturnType<typeof trackRequests>) {
  await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
  await page.locator(".vehicle-search__result").first().click();
  await expect(page.getByRole("status").getByRole("listitem")).not.toHaveCount(0);
  await page.getByRole("button", { name: "Continuer ma demande" }).click();
  await requests.tokenFrom(page);
  await page.getByRole("link", { name: "Choisir la panne" }).click();
  await page.getByTestId("describe-link").click();
  await expect(page).toHaveURL(/\/request\/[A-Za-z0-9_-]{43}\/describe$/);
}

export async function describeIssue(page: Page, text: string) {
  await page.getByLabel("Que se passe-t-il ?").fill(text);
  await page.getByTestId("describe-submit").click();
}

