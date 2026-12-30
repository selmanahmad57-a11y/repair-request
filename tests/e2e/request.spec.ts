import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./test";
import { fillRateLimit } from "./fixtures";
import { REQUEST_URL, sha256, sql, trackRequests, useOwnIp, WCAG } from "./support";

const requests = trackRequests();
const tokenFrom = (page: Page) => requests.tokenFrom(page);

/** Choisit « Renault Clio IV diesel » par la recherche. */
async function chooseClio4Diesel(page: Page) {
  await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "clio 4 diesel" })}`);
  await page.locator(".vehicle-search__result").first().click();
  await expect(page.getByTestId("vehicle-selection").getByRole("listitem")).toHaveText(["Renault", "Clio", "Clio IV", "Diesel"]);
}

test.describe("F1 — plaque facultative et création de la demande", () => {
  test.beforeEach(async ({ page }) => useOwnIp(page));

  // Nettoyage des demandes créées par les tests.
  test.afterAll(async () => requests.cleanup());

  test("bouton d'envoi : état « en cours » et un seul envoi malgré un double clic (§9)", async ({ page }) => {
    await chooseClio4Diesel(page);
    // Les actions serveur sont des POST portant l'en-tête Next-Action : on les compte et on retarde la première,
    // pour observer l'état « en cours » et tenter un second envoi pendant ce temps.
    let actions = 0;
    await page.route("**/fr/vehicle**", async (route) => {
      const request = route.request();
      if (request.method() === "POST" && request.headers()["next-action"]) {
        actions += 1;
        await new Promise((resolve) => setTimeout(resolve, 1500)); // hardcode-ok: délai d'observation du test
      }
      await route.continue();
    });
    const submit = page.locator('button[type="submit"][aria-describedby="vehicle-next"]');
    await expect(submit).toHaveText("Continuer ma demande");
    await submit.click();
    await expect(submit).toHaveText("Envoi en cours…");
    await expect(submit).toHaveAttribute("aria-busy", "true");
    await expect(submit).toHaveAttribute("aria-disabled", "true");
    // Le bouton garde le focus ; un second clic et la touche Entrée sont ignorés.
    await expect(submit).toBeFocused();
    // force : Playwright refuse de cliquer un bouton aria-disabled, un utilisateur le peut.
    await submit.click({ force: true });
    await submit.press("Enter");
    await tokenFrom(page);
    expect(actions).toBe(1);
  });

  test("plaque invalide refusée, puis plaque valide chiffrée en base avec l'id de clé", async ({ page }) => {
    await chooseClio4Diesel(page);
    const plate = page.getByLabel("Plaque d'immatriculation (facultatif)");
    // Type de véhicule (F4) : le premier est présélectionné ; le choix est conservé après une erreur.
    await expect(page.getByRole("radio", { name: "Voiture" })).toBeChecked();
    await page.getByRole("radio", { name: "Utilitaire" }).check();
    await plate.fill("AB-12-CD");
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "ne correspond pas au format attendu" })).toBeVisible();
    await expect(plate).toHaveAttribute("aria-invalid", "true");
    await expect(plate).toHaveValue("AB-12-CD");
    await expect(page.getByRole("radio", { name: "Utilitaire" })).toBeChecked();

    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);

    await plate.fill("ab-123-cd");
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    const token = await tokenFrom(page);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Votre demande est commencée");
    await expect(page.getByTestId("plate-status")).toHaveText("Enregistrée (chiffrée)");
    await expect(page.locator(".summary__vehicle")).toContainText("Utilitaire");
    await expect(page.locator("body")).not.toContainText("AB-123-CD");

    const [row] = await sql().query("select plate_encrypted, energy, vehicle_type, access_token_hash from requests where access_token_hash = $1", [
      sha256(token),
    ]);
    expect(row?.energy).toBe("diesel");
    expect(row?.vehicle_type).toBe("van");
    // Format « v1:<id de clé>:<iv>:<tag>:<chiffré> », id de la clé active de l'environnement.
    expect(row?.plate_encrypted).toMatch(/^v1:[A-Za-z0-9_-]+:[\w-]+:[\w-]+:[\w-]+$/);
    if (process.env.PLATE_ENCRYPTION_KEY_ID) {
      expect(row?.plate_encrypted.split(":")[1]).toBe(process.env.PLATE_ENCRYPTION_KEY_ID);
    }
    expect(row?.plate_encrypted).not.toContain("AB-123-CD");
    expect(row?.plate_encrypted).not.toContain("AB123CD");
    // Le jeton lui-même n'est pas en base.
    const [clear] = await sql().query("select count(*)::int as n from requests where access_token_hash = $1", [token]);
    expect(clear?.n).toBe(0);
  });

  test("sans plaque : la demande est créée", async ({ page }) => {
    await chooseClio4Diesel(page);
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    const token = await tokenFrom(page);
    await expect(page.getByTestId("plate-status")).toHaveText("Non renseignée");
    const [row] = await sql().query("select plate_encrypted from requests where access_token_hash = $1", [sha256(token)]);
    expect(row?.plate_encrypted).toBeNull();
  });

  test("suggestion de modèle sans génération (« 208 électrique ») : demande créée avec « Je ne sais pas »", async ({
    page,
  }) => {
    await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "208 électrique" })}`);
    const first = page.locator(".vehicle-search__result").first();
    await expect(first.locator(".vehicle-search__name")).toHaveText("Peugeot 208");
    await first.click();

    await expect(page.getByTestId("vehicle-selection").getByRole("listitem")).toHaveText(["Peugeot", "208", "Électrique"]);
    await expect(page.getByLabel("Génération", { exact: true })).toHaveValue("unknown");
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    const token = await tokenFrom(page);

    const [row] = await sql().query(
      "select r.generation_id, r.energy, m.name as model from requests r join vehicle_models m on m.id = r.model_id where access_token_hash = $1",
      [sha256(token)],
    );
    expect(row).toMatchObject({ generation_id: null, energy: "electric", model: "208" });
  });

  test("suggestion de modèle sans énergie (« 208 ») : génération « Je ne sais pas », énergie à choisir", async ({ page }) => {
    await page.goto(`/fr/vehicle?${new URLSearchParams({ q: "208" })}`);
    await page.locator(".vehicle-search__result").first().click();
    await expect(page.getByLabel("Génération", { exact: true })).toHaveValue("unknown");
    // Énergie à choisir : pas encore de type ni de plaque ; le choix s'applique aussitôt.
    await expect(page.getByLabel("Plaque d'immatriculation (facultatif)")).toHaveCount(0);
    await page.getByRole("radio", { name: "Électrique" }).check();
    await expect(page.getByTestId("vehicle-selection").getByRole("listitem")).toHaveText(["Peugeot", "208", "Électrique"]);
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await tokenFrom(page);
  });

  test("page de la demande : noindex et Referrer-Policy no-referrer", async ({ page }) => {
    await chooseClio4Diesel(page);
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await tokenFrom(page);
    // Chargement complet de la page (la redirection de l'action serveur se fait côté client).
    const response = await page.goto(page.url());
    expect(response?.status()).toBe(200);
    const headers = response?.headers() ?? {};
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["x-robots-tag"]).toContain("noindex");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  });

  test("jeton trop court, mal formé ou inconnu : page 404", async ({ page }) => {
    for (const token of ["pas-un-jeton", "00000000-0000-4000-8000-000000000000x", randomBytes(15).toString("base64url")]) {
      const response = await page.goto(`/fr/request/${token}`);
      expect(response?.status(), token).toBe(404);
    }
    const unknown = await page.goto(`/fr/request/${randomBytes(32).toString("base64url")}`);
    expect(unknown?.status()).toBe(404);
    expect(unknown?.headers()["referrer-policy"]).toBe("no-referrer");
  });

  test("limite de création de demandes par adresse IP (valeur en paramètre)", async ({ page }) => {
    const ip = await useOwnIp(page);
    const [setting] = await sql().query(
      "select value from settings where key = 'request.create_limit_per_ip' and country_code is null",
    );
    const limit = Number(setting?.value);
    expect(limit).toBeGreaterThan(0);

    // Toutes les créations sauf la dernière sont enregistrées en base pour cette IP ; la dernière passe à l'écran.
    await fillRateLimit("request.create", ip, limit - 1);
    await chooseClio4Diesel(page);
    const vehicleUrl = page.url();
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await tokenFrom(page);
    await page.goto(vehicleUrl);
    await page.getByLabel("Plaque d'immatriculation (facultatif)").fill("AB-123-CD");
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Trop de demandes" })).toBeVisible();
    await expect(page).not.toHaveURL(REQUEST_URL);
    // La saisie est conservée pour réessayer plus tard.
    await expect(page.getByLabel("Plaque d'immatriculation (facultatif)")).toHaveValue("AB-123-CD");

    // Une autre adresse IP n'est pas bloquée.
    await useOwnIp(page);
    await page.goto(vehicleUrl);
    await page.getByRole("button", { name: "Continuer ma demande" }).click();
    await tokenFrom(page);
  });
});
