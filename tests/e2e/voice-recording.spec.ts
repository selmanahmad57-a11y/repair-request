import { expect, test } from "@playwright/test";
import { openDescribe } from "./describe-support";
import { trackRequests, useOwnIp } from "./support";

const requests = trackRequests();

// Micro simulé par Chrome (son de test), autorisé sans demande : nouveau navigateur pour ce fichier seulement.
test.use({
  permissions: ["microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test.describe("F3 — enregistrement du message vocal dans le navigateur", () => {
  test.beforeEach(async ({ page }) => useOwnIp(page));
  test.afterAll(async () => requests.cleanup());

  test("enregistrer puis arrêter : le message est prêt à être envoyé, et peut être supprimé", async ({ page }) => {
    await openDescribe(page, requests);
    await page.getByTestId("voice-record").click();
    await expect(page.getByTestId("voice-status")).toContainText("sur 60 s");
    await expect(page.getByTestId("voice-status")).toContainText("1 s sur 60 s");
    await page.getByTestId("voice-stop").click();
    await expect(page.getByTestId("voice-preview")).toBeVisible();
    expect(await page.getByTestId("voice-input").evaluate((input: HTMLInputElement) => input.files?.[0]?.size ?? 0)).toBeGreaterThan(0);
    await page.getByTestId("voice-remove").click();
    await expect(page.getByTestId("voice-preview")).toHaveCount(0);
    expect(await page.getByTestId("voice-input").evaluate((input: HTMLInputElement) => input.files?.length ?? 0)).toBe(0);
  });
});
