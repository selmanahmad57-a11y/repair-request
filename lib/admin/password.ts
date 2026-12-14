import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

/**
 * Hachage des mots de passe administrateur : scrypt (Node), sel aléatoire, comparaison à temps constant.
 * Format stocké : « scrypt$<log2 N>$<r>$<p>$<sel base64url>$<empreinte base64url> » — les paramètres voyagent avec
 * l'empreinte, ce qui permet de les renforcer plus tard sans invalider les comptes existants.
 */
// hardcode-ok: paramètres cryptographiques de scrypt (recommandation OWASP : N = 2^16, r = 8, p = 2), techniques
const PARAMS = { log2N: 16, r: 8, p: 2 };
// hardcode-ok: tailles cryptographiques (sel, empreinte) en octets
const SALT_BYTES = 16;
// hardcode-ok: taille de l'empreinte en octets
const KEY_BYTES = 64;
// hardcode-ok: mémoire maximale autorisée pour scrypt (128 × N × r × p, avec marge), en octets
const MAX_MEMORY = 256 * 1024 * 1024;
const PREFIX = "scrypt";

function derive(password: string, salt: Buffer, log2N: number, r: number, p: number): Promise<Buffer> {
  const options: ScryptOptions = { N: 1 << log2N, r, p, maxmem: MAX_MEMORY };
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const { log2N, r, p } = PARAMS;
  const key = await derive(password, salt, log2N, r, p);
  return [PREFIX, log2N, r, p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

/** Vrai si le mot de passe correspond à l'empreinte ; faux pour toute empreinte mal formée. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [prefix, log2N, r, p, salt, key] = stored.split("$");
  if (prefix !== PREFIX || !salt || !key) return false;
  const [n, blockSize, parallel] = [log2N, r, p].map(Number);
  if (![n, blockSize, parallel].every((value) => Number.isInteger(value) && value! > 0)) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(password, Buffer.from(salt, "base64url"), n!, blockSize!, parallel!);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Empreinte factice, vérifiée quand l'e-mail est inconnu : la réponse prend le même temps,
 * ce qui ne révèle pas quels comptes existent.
 */
let dummyHash: Promise<string> | undefined;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(SALT_BYTES).toString("base64url"));
  return dummyHash;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
