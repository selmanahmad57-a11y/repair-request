import { createSign } from "node:crypto";
import { z } from "zod";

/**
 * Jeton d'accès Google Cloud pour un compte de service, sans SDK (OAuth 2.0, « JWT bearer grant ») — vérifié le
 * 14/12/2026 sur developers.google.com/identity/protocols/oauth2/service-account :
 * - JWT signé RS256 : en-tête { alg: "RS256", typ: "JWT" } ; revendications iss (adresse du compte), scope, aud
 *   (adresse d'échange du jeton), iat, exp (au plus une heure après iat) ;
 * - POST sur token_uri, formulaire grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=<JWT> ;
 * - réponse { access_token, expires_in, token_type: "Bearer" }. Le jeton est gardé jusqu'à peu avant son expiration.
 */
// hardcode-ok: portée OAuth de Google Cloud (identifiant de droits, pas une adresse appelée)
export const CLOUD_PLATFORM_SCOPE = "https://www.googleapis.com/auth/cloud-platform";
// hardcode-ok: durée de vie maximale d'une assertion JWT (une heure, règle de Google)
const ASSERTION_SECONDS = 3600;
// hardcode-ok: marge avant expiration du jeton (secondes)
const REFRESH_MARGIN_SECONDS = 60;
// hardcode-ok: millisecondes par seconde
const MS_PER_SECOND = 1000;

export interface ServiceAccount {
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}

const base64url = (value: string | Buffer) => Buffer.from(value).toString("base64url");

export function signJwt(account: ServiceAccount, scope: string, nowSeconds: number): string {
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({ iss: account.clientEmail, scope, aud: account.tokenUri, iat: nowSeconds, exp: nowSeconds + ASSERTION_SECONDS }),
  );
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(account.privateKey);
  return `${header}.${claims}.${base64url(signature)}`;
}

const tokenSchema = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() });

export function createTokenSource(options: { account: ServiceAccount; scope?: string; fetch?: typeof fetch; now?: () => number; timeoutMs: number }) {
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  let cached: { token: string; expiresAt: number } | null = null;
  return async function accessToken(): Promise<string> {
    const nowSeconds = Math.floor(now() / MS_PER_SECOND);
    if (cached && cached.expiresAt - REFRESH_MARGIN_SECONDS > nowSeconds) return cached.token;
    const response = await doFetch(options.account.tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: signJwt(options.account, options.scope ?? CLOUD_PLATFORM_SCOPE, nowSeconds),
      }),
      signal: AbortSignal.timeout(options.timeoutMs),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`jeton Google refusé (statut ${response.status})`);
    const parsed = tokenSchema.parse(await response.json());
    cached = { token: parsed.access_token, expiresAt: nowSeconds + parsed.expires_in };
    return cached.token;
  };
}
