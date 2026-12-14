import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

// Poste local : variables de .env.local (sans écraser celles déjà définies). En CI, ce fichier n'existe pas.
loadEnv({ path: [".env.local"], quiet: true });

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
/**
 * Navigateur installé à utiliser à la place de celui de Playwright (ex. « chrome » pour Google Chrome) : utile quand
 * Playwright ne fournit plus de navigateur pour le système (macOS 12). Non défini en CI : navigateur de Playwright.
 */
const channel = process.env.PLAYWRIGHT_CHANNEL || undefined;
const registryMockUrl = `http://localhost:${process.env.COMPANY_REGISTRY_MOCK_PORT ?? "3999"}`;

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel } },
  ],
  webServer: [
    // Services externes factices (registre des entreprises, géocodage) : COMPANY_REGISTRY_FR_URL et GEOCODER_FR_URL
    // doivent pointer dessus. Aucun appel aux API réelles.
    {
      command: "node tests/e2e/mocks/external-services.mjs",
      url: `${registryMockUrl}/health`,
      reuseExistingServer: !process.env.CI,
    },
    ...(process.env.PLAYWRIGHT_BASE_URL
      ? []
      : [{ command: process.env.CI ? "pnpm start" : "pnpm dev", url: baseURL, reuseExistingServer: !process.env.CI }]),
  ],
});
