import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
const registryMockUrl = `http://localhost:${process.env.COMPANY_REGISTRY_MOCK_PORT ?? "3999"}`;

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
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
