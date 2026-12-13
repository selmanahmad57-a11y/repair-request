import { createHash, randomInt } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { expect, type Page } from "@playwright/test";
import { config as loadEnv } from "dotenv";

loadEnv({ path: [".env.local"], quiet: true });

export const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
export const REQUEST_URL = /\/(?:fr|en|pt|ar)\/request\/([A-Za-z0-9_-]{43})$/;

export function sql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquante pour les tests e2e");
  return neon(url);
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

// En-tête lu par l'application pour l'IP du client : CLIENT_IP_HEADER s'il est défini (voir PR « en-tête de
// l'adresse IP paramétrable »), sinon x-forwarded-for, l'en-tête lu par défaut.
const CLIENT_IP_HEADER = process.env.CLIENT_IP_HEADER ?? "x-forwarded-for";

/** Adresse IP de documentation (RFC 5737) propre au test : la limite par IP ne dépend pas des autres tests. */
export async function useOwnIp(page: Page) {
  await page.setExtraHTTPHeaders({ [CLIENT_IP_HEADER]: `198.51.100.${randomInt(1, 255)}, 203.0.113.${randomInt(1, 255)}` });
}

/** Demandes créées par les tests d'un fichier, supprimées à la fin (cleanupRequests). */
export function trackRequests() {
  const hashes: string[] = [];
  return {
    /** Jeton lu dans l'URL de la page de la demande ; son empreinte est retenue pour le nettoyage. */
    async tokenFrom(page: Page): Promise<string> {
      await expect(page).toHaveURL(REQUEST_URL);
      const token = REQUEST_URL.exec(new URL(page.url()).pathname)?.[1] ?? "";
      hashes.push(sha256(token));
      return token;
    },
    async cleanup() {
      if (hashes.length > 0) await sql().query("delete from requests where access_token_hash = any($1::text[])", [hashes]);
    },
  };
}
