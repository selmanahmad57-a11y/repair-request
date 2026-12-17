import { createHash, randomInt } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { expect, type Page } from "@playwright/test";
import { config as loadEnv } from "dotenv";

loadEnv({ path: [".env.local"], quiet: true });

/** Serveur testé : serveur de développement (pnpm test:e2e:dev), bien plus lent à la première visite de chaque page. */
export const DEV_SERVER = process.env.E2E_DEV === "1";

export const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
export const REQUEST_URL = /\/(?:fr|en|pt|ar)\/request\/([A-Za-z0-9_-]{43})$/;

export function sql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquante pour les tests e2e");
  return neon(url);
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/**
 * Adresse IP de documentation (IPv6 2001:db8::/32, RFC 3849) propre au test, dans l'en-tête paramétré
 * (CLIENT_IP_HEADER), suivie d'un proxy (RFC 5737) : la limite par IP ne dépend pas des autres tests.
 * 64 bits aléatoires : aucune collision avec les exécutions précédentes encore dans la fenêtre de limite.
 */
export async function useOwnIp(page: Page): Promise<string> {
  const header = process.env.CLIENT_IP_HEADER;
  if (!header) throw new Error("CLIENT_IP_HEADER manquante pour les tests e2e");
  const groups = Array.from({ length: 4 }, () => randomInt(0, 0x10000).toString(16));
  const ip = `2001:db8:${groups.join(":")}::1`;
  await page.setExtraHTTPHeaders({ [header]: `${ip}, 203.0.113.${randomInt(1, 255)}` });
  return ip;
}

/** Demandes créées par les tests d'un fichier, supprimées à la fin (cleanupRequests). */
export function trackRequests() {
  const hashes: string[] = [];
  return {
    /** Jeton d'une demande créée par une fixture (tests/e2e/fixtures.ts), à nettoyer à la fin. */
    track(token: string) {
      hashes.push(sha256(token));
    },
    /** Jeton lu dans l'URL de la page de la demande ; son empreinte est retenue pour le nettoyage. */
    async tokenFrom(page: Page): Promise<string> {
      // Création de la demande (action serveur) : plus lente quand toute la suite tourne en parallèle.
      // Serveur de développement : l'action et la page suivante sont compilées au premier appel.
      await expect(page).toHaveURL(REQUEST_URL, { timeout: DEV_SERVER ? 120_000 : 15_000 });
      const token = REQUEST_URL.exec(new URL(page.url()).pathname)?.[1] ?? "";
      hashes.push(sha256(token));
      return token;
    },
    async cleanup() {
      if (hashes.length > 0) await sql().query("delete from requests where access_token_hash = any($1::text[])", [hashes]);
    },
  };
}

/**
 * Étape « panne » : coche une pièce ou prestation du catalogue comme le ferait le client (tuile de son thème, puis
 * « Pièces et prestations », puis la carte).
 */
export async function chooseCatalogItem(page: Page, key: string) {
  const [row] = await sql().query(
    "select s.key from repair_items i join repair_systems s on s.id = i.system_id where i.key = $1",
    [key],
  );
  await page.getByTestId(`theme-${row?.key}`).click();
  const items = page.getByTestId(`items-${row?.key}`);
  await items.locator(":scope > summary").click();
  const card = items.locator(`li[data-key="${key}"]`);
  await card.locator("label").click();
  await expect(card.locator("input")).toBeChecked();
}
