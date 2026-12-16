import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { describeIssue, openDescribe } from "./describe-support";
import { trackRequests, useOwnIp, WCAG } from "./support";

const requests = trackRequests();
const open = (page: Page) => openDescribe(page, requests);

// Adaptateur IA factice (AI_ADAPTER=fake) : propositions par mots communs avec le catalogue, prix fictifs.
test.describe("F3 — description libre par texte", () => {
  test.beforeEach(async ({ page }) => useOwnIp(page));
  test.afterAll(async () => requests.cleanup());

  test("propositions du catalogue, estimation indicative, alerte sécurité ; données personnelles retirées", async ({ page }) => {
    await open(page);
    await describeIssue(page, "freins");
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
    await open(page);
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
    await open(page);
    await page.goto(page.url().replace("/fr/", "/ar/"));
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByTestId("describe-input")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });
});

/** Photo de téléphone simulée : JPEG avec position GPS, marque d'appareil et date dans l'EXIF. */
async function phonePhoto(color: string): Promise<Buffer> {
  return sharp({ create: { width: 1200, height: 900, channels: 3, background: color } })
    .jpeg()
    .withExif({
      IFD0: { Make: "Testphone", DateTime: "2026:12:14 09:30:00" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "47/1 28/1 12/1", GPSLongitudeRef: "W", GPSLongitude: "0/1 33/1 6/1" },
    })
    .toBuffer();
}

/** Début d'un fichier WebM (en-tête EBML) : reconnu comme audio ; l'IA factice renvoie une transcription fixe. */
const fakeVoice = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(2048, 1)]);

test.describe("F3 — message vocal et photos (S12)", () => {
  test.beforeEach(async ({ page }) => useOwnIp(page));
  test.afterAll(async () => requests.cleanup());

  test("photos : consigne de cadrage, 3 au plus, métadonnées (GPS) supprimées ; alerte pneus", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("photo-framing")).toContainText("plaque d'immatriculation");

    const photos = await Promise.all(["#aa0000", "#00aa00", "#0000aa", "#aaaa00"].map(phonePhoto));
    const files = photos.map((buffer, i) => ({ name: `IMG_000${i}.jpg`, mimeType: "image/jpeg", buffer }));
    await page.getByTestId("photos-input").setInputFiles(files);
    await expect(page.getByTestId("photos-error")).toContainText("au plus 3 photos");

    await page.getByTestId("photos-input").setInputFiles(files.slice(0, 2));
    await expect(page.getByTestId("photos-preview").getByRole("img")).toHaveCount(2);
    await describeIssue(page, "Pneu crevé depuis ce matin.");

    await expect(page.getByTestId("describe-result")).toHaveAttribute("data-status", "analyzed");
    await expect(page.getByTestId("safety-alert").locator("[data-topic]")).toHaveAttribute("data-topic", "tyres");
    await page.getByText("Voir ce que le garage recevra").click();
    const images = page.getByTestId("sheet-photos").getByRole("img");
    await expect(images).toHaveCount(2);

    for (const src of await images.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("src") ?? ""))) {
      const response = await page.request.get(src);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe("image/jpeg");
      expect(response.headers()["cache-control"]).toContain("no-store");
      const body = await response.body();
      const metadata = await sharp(body).metadata();
      expect(metadata.exif).toBeUndefined();
      expect(body.toString("latin1")).not.toMatch(/Exif|Testphone|2026:12:14/);
    }
    // Sans le jeton de la demande, le fichier est introuvable.
    const src = (await images.first().getAttribute("src")) ?? "";
    expect((await page.request.get(src.replace(/request\/[^/]+\//, `request/${"A".repeat(43)}/`))).status()).toBe(404);

    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations).toEqual([]);
  });

  test("message vocal seul : transcription nettoyée, message joint au garage ; alerte freinage", async ({ page }) => {
    await open(page);
    await expect(page.getByText("60 secondes au maximum")).toBeVisible();
    await page.getByTestId("voice-input").setInputFiles({ name: "message.webm", mimeType: "audio/webm", buffer: fakeVoice });
    await page.getByTestId("describe-submit").click();

    await expect(page.getByTestId("describe-result")).toHaveAttribute("data-status", "analyzed");
    await expect(page.getByTestId("safety-alert").locator('[data-topic="brakes"]')).toBeVisible();
    await page.getByText("Voir ce que le garage recevra").click();
    const transcript = page.getByTestId("sheet-transcript");
    await expect(transcript).toContainText("pédale de frein est molle");
    await expect(transcript).toContainText("[phone]");
    await expect(transcript).not.toContainText("06 12");
    await expect(page.getByTestId("sheet-original")).toHaveCount(0);
    const audio = await page.getByTestId("sheet-voice").getAttribute("src");
    const response = await page.request.get(audio ?? "");
    expect(response.headers()["content-type"]).toBe("audio/webm");
    expect((await response.body()).length).toBe(fakeVoice.length);
  });

  test("sans texte ni message vocal (même avec des photos) : description trop courte", async ({ page }) => {
    await open(page);
    await page.getByTestId("describe-submit").click();
    await expect(page.getByTestId("describe-error")).toContainText("au moins 10 caractères");
    // Photos seules : jamais envoyées à l'IA (§12), donc rien à analyser.
    await expect(page.getByText("jamais à l'analyse automatique")).toBeVisible();
    const buffer = await phonePhoto("#aa0000");
    await page.getByTestId("photos-input").setInputFiles({ name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer });
    await expect(page.getByTestId("photos-preview").getByRole("img")).toHaveCount(1);
    await page.getByTestId("describe-submit").click();
    await expect(page.getByTestId("describe-error")).toContainText("au moins 10 caractères");
    await expect(page.getByTestId("describe-result")).toHaveCount(0);
  });
});

test.describe("F2 — alertes de sécurité dans le catalogue", () => {
  test.beforeEach(async ({ page }) => useOwnIp(page));
  test.afterAll(async () => requests.cleanup());

  test("direction, freinage et pneus signalés ; rien pour l'entretien", async ({ page }) => {
    await open(page);
    await page.goBack();
    // Alertes en tête du thème ouvert (symptômes et pièces du système).
    const view = page.getByTestId("theme-view");
    for (const [theme, topic] of [
      ["steering_suspension", "steering"],
      ["brakes", "brakes"],
    ]) {
      await page.getByTestId(`theme-${theme}`).click();
      await expect(view.getByTestId("safety-alert").locator(`[data-topic="${topic}"]`)).toBeVisible();
      await page.getByTestId("all-themes").click();
    }
    await page.getByTestId("theme-maintenance").click();
    await expect(view).toHaveAttribute("data-theme", "maintenance");
    await expect(view.getByTestId("safety-alert")).toHaveCount(0);
  });
});
