import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

// Poste local : variables de .env.local (sans écraser celles déjà définies). En CI, ce fichier n'existe pas.
loadEnv({ path: [".env.local"], quiet: true });

const ci = Boolean(process.env.CI);
/**
 * pnpm test:e2e:dev (E2E_DEV=1) : parcours complet (full-journey.spec.ts) sur le serveur de développement (`next dev`),
 * dans son propre dossier de compilation (NEXT_DIST_DIR) pour tourner à côté de celui du poste. Vérifie que le
 * développement reste utilisable (CSP assouplie, aucune erreur de console). Compilation à la première visite de chaque
 * page : délais longs.
 */
const devServer = process.env.E2E_DEV === "1";
/**
 * Serveur testé :
 * - CI : `pnpm start` (build fait avant) sur le port 3000 ;
 * - poste local : build de production lancé par Playwright sur un port dédié (E2E_PORT, 3100 par défaut), jamais le
 *   serveur de développement en cours (port 3000), dont les variables d'environnement ne sont pas maîtrisées ;
 * - PLAYWRIGHT_BASE_URL : serveur déjà lancé par ailleurs, à démarrer soi-même avec les variables de e2eEnv.
 */
const port = process.env.E2E_PORT ?? (ci ? "3000" : devServer ? "3200" : "3100");
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${port}`;
/**
 * Navigateur installé à utiliser à la place de celui de Playwright (ex. « chrome » pour Google Chrome) : utile quand
 * Playwright ne fournit plus de navigateur pour le système (macOS 12). Non défini en CI : navigateur de Playwright.
 */
const channel = process.env.PLAYWRIGHT_CHANNEL || undefined;
const registryMockUrl = `http://localhost:${process.env.COMPANY_REGISTRY_MOCK_PORT ?? "3999"}`;

/**
 * Intégrations des tests e2e, identiques en CI et en local, QUELLE QUE SOIT la configuration de .env.local :
 * registre des entreprises et géocodage factices (tests/e2e/mocks), messages écrits par l'adaptateur console,
 * IA factice, stockage en mémoire. Aucun appel à un service réel, aucun envoi réel. Ces valeurs remplacent celles de
 * .env.local pour le serveur lancé par Playwright et pour les tests eux-mêmes.
 */
const e2eEnv = {
  // Build de production avec des intégrations factices : environnement « test » (garde-fous de production inactifs).
  APP_ENV: "test",
  APP_BASE_URL: baseURL,
  CLIENT_IP_HEADER: "x-forwarded-for",
  COMPANY_REGISTRY_FR_URL: registryMockUrl,
  COMPANY_REGISTRY_USER_AGENT: "repair-request-e2e",
  GEOCODER_FR_URL: `${registryMockUrl}/geocodage`,
  GEOCODER_USER_AGENT: "repair-request-e2e",
  NOTIFY_EMAIL_ADAPTER: "console",
  NOTIFY_SMS_ADAPTER: "console",
  NOTIFY_WHATSAPP_ADAPTER: "console",
  NOTIFY_OUTBOX_DIR: process.env.NOTIFY_OUTBOX_DIR || join(tmpdir(), "repair-request-e2e-outbox"),
  AI_ADAPTER: "fake",
  STORAGE_ADAPTER: "memory",
  // Secret des tâches planifiées (/api/jobs/*), propre à l'exécution : tiré une fois, hérité par les workers.
  CRON_SECRET: (process.env.E2E_CRON_SECRET ||= randomBytes(32).toString("hex")),
};
Object.assign(process.env, e2eEnv);

export default defineConfig({
  testDir: "tests/e2e",
  ...(devServer
    ? {
        testMatch: "full-journey.spec.ts",
        // hardcode-ok: délais du serveur de développement (compilation à la première visite), techniques
        timeout: 600_000,
        expect: { timeout: 60_000 },
      }
    : {}),
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [["github"], ["html", { open: "never" }]] : "list",
  // hardcode-ok: délai de navigation du serveur de développement, technique
  use: { baseURL, trace: "retain-on-failure", ...(devServer ? { navigationTimeout: 120_000 } : {}) },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel } },
    // Serveur de développement : un seul navigateur suffit (on vérifie le serveur, pas la mise en page).
    ...(devServer ? [] : [{ name: "mobile", use: { ...devices["Pixel 7"], channel } }]),
  ],
  webServer: [
    // Services externes factices (registre des entreprises, géocodage). Aucun appel aux API réelles.
    {
      command: "node tests/e2e/mocks/external-services.mjs",
      url: `${registryMockUrl}/health`,
      reuseExistingServer: !ci,
    },
    ...(process.env.PLAYWRIGHT_BASE_URL
      ? []
      : [
          {
            command: devServer ? `pnpm dev --port ${port}` : ci ? "pnpm start" : `pnpm build && pnpm start --port ${port}`,
            url: baseURL,
            env: devServer ? { ...e2eEnv, NEXT_DIST_DIR: ".next-e2e-dev" } : e2eEnv,
            // Jamais un serveur déjà lancé : ses variables ne seraient pas celles des tests.
            reuseExistingServer: false,
            // Local : le build précède le démarrage.
            timeout: (ci && !devServer ? 60 : 600) * 1000,
          },
        ]),
  ],
});
