import { createHash, randomBytes } from "node:crypto";

/**
 * Jeton d'accès d'une demande, seul moyen d'ouvrir sa page (/request/<jeton>).
 * - 256 bits aléatoires (crypto), encodés en base64url ; minimum exigé à la lecture : 128 bits.
 * - En base, seule son empreinte SHA-256 est stockée : une fuite de la base ne donne pas les liens.
 */
// hardcode-ok: tailles cryptographiques (techniques, sans signification métier)
const TOKEN_BYTES = 32;
// hardcode-ok: entropie minimale exigée d'un jeton d'accès
export const MIN_TOKEN_BITS = 128;
// hardcode-ok: bits par octet
const BITS_PER_BYTE = 8;

const BASE64URL = /^[A-Za-z0-9_-]+$/;

export function generateAccessToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** Nombre de bits portés par un jeton base64url canonique (sans remplissage ni bits parasites), 0 sinon. */
export function tokenBits(token: string): number {
  if (!BASE64URL.test(token)) return 0;
  const bytes = Buffer.from(token, "base64url");
  return bytes.toString("base64url") === token ? bytes.length * BITS_PER_BYTE : 0;
}

/** Vrai si le jeton est du base64url d'au moins 128 bits. Tout autre jeton est refusé sans requête en base. */
export function isAcceptableToken(token: string): boolean {
  return tokenBits(token) >= MIN_TOKEN_BITS;
}

export function hashAccessToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
