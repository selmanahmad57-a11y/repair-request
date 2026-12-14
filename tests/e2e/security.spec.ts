import { expect, test, type Page } from "@playwright/test";
import { seedGarage } from "./fixtures";
import { garageRun } from "./garage-support";
import { useOwnIp as ownIp } from "./support";

/**
 * §9 — en-têtes de sécurité : CSP stricte avec nonce sur les pages (aucune violation, pages interactives), durcissement
 * commun, politique propre aux API. Les routes de fichiers gardent leur bac à sable (admin-garages.spec.ts).
 */
const run = garageRun();

test.afterAll(async () => run.cleanup());
test.beforeEach(async ({ page }) => ownIp(page));

/** Violations de la CSP signalées par le navigateur pendant la visite. */
async function watchViolations(page: Page): Promise<string[]> {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /Content Security Policy/i.test(message.text())) violations.push(message.text());
  });
  return violations;
}

test("pages : CSP avec nonce propre à chaque requête, scripts autorisés, aucune violation", async ({ page }) => {
  const violations = await watchViolations(page);
  const { slug } = await seedGarage(run);
  const nonces = new Set<string>();
  for (const path of ["/fr", "/ar/vehicle", `/fr/garages/${slug}`, "/fr/garage/login", "/fr/admin/login"]) {
    const response = await page.goto(path);
    const policy = response?.headers()["content-security-policy"] ?? "";
    const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
    expect(nonce, path).toBeTruthy();
    nonces.add(nonce!);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain("unsafe-inline");
    // Les scripts de Next.js portent le nonce de la requête.
    const scripts = await page.locator("script[src]").evaluateAll((nodes) => nodes.map((node) => (node as HTMLScriptElement).nonce));
    expect(scripts.length, path).toBeGreaterThan(0);
    for (const value of scripts) expect(value, path).toBe(nonce);
  }
  expect(nonces.size).toBe(5);

  // Page interactive (scripts exécutés) : la recherche de véhicule répond à la saisie.
  await page.goto("/fr/vehicle");
  await page.getByRole("searchbox").fill("clio 4 diesel");
  await expect(page.locator(".vehicle-search__result").first()).toBeVisible();
  expect(violations).toEqual([]);
});

test("en-têtes communs ; API : rien d'exécutable", async ({ page }) => {
  const response = await page.goto("/fr");
  const headers = response!.headers();
  expect(headers["strict-transport-security"]).toMatch(/max-age=\d+/);
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("microphone=(self)");
  expect(headers["x-powered-by"]).toBeUndefined();

  // Pages à jeton : jamais de Referer, même avec le durcissement commun.
  expect((await page.request.get("/fr/request/inconnu")).headers()["referrer-policy"]).toBe("no-referrer");

  const api = await page.request.get("/api/vehicles/search?q=clio");
  expect(api.headers()["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'none'");
  expect(api.headers()["x-content-type-options"]).toBe("nosniff");
});
