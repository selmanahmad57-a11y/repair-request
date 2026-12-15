import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Mots de passe à usage unique fondés sur le temps (TOTP, RFC 6238), compatibles avec les applications
 * d'authentification courantes : HMAC-SHA1, 6 chiffres, pas de 30 secondes. Fonctions pures (aucune base, aucun
 * environnement) : testables sans configuration.
 */
// hardcode-ok: paramètres standard RFC 6238 attendus par les applications d'authentification (technique)
export const TOTP_PERIOD_SECONDS = 30;
// hardcode-ok: nombre de chiffres standard RFC 6238 (technique)
export const TOTP_DIGITS = 6;
// hardcode-ok: taille de secret recommandée par la RFC 4226 (160 bits), technique
const SECRET_BYTES = 20;
// hardcode-ok: millisecondes par seconde
const MS_PER_SECOND = 1000;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
// hardcode-ok: bits par caractère base32 / par octet (technique)
const BASE32_BITS = 5;
// hardcode-ok: bits par octet
const BYTE_BITS = 8;

export function generateTotpSecret(): Buffer {
  return randomBytes(SECRET_BYTES);
}

/** Base32 sans remplissage (RFC 4648), le format attendu par les applications d'authentification. */
export function base32Encode(data: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of data) {
    value = (value << BYTE_BITS) | byte;
    bits += BYTE_BITS;
    while (bits >= BASE32_BITS) {
      output += BASE32_ALPHABET[(value >>> (bits - BASE32_BITS)) & 31]; // hardcode-ok: masque 5 bits
      bits -= BASE32_BITS;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (BASE32_BITS - bits)) & 31]; // hardcode-ok: masque 5 bits
  return output;
}

export function base32Decode(text: string): Buffer {
  const clean = text.replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) throw new Error("Caractère base32 invalide");
    value = (value << BASE32_BITS) | index;
    bits += BASE32_BITS;
    if (bits >= BYTE_BITS) {
      bytes.push((value >>> (bits - BYTE_BITS)) & 0xff); // hardcode-ok: masque d'un octet
      bits -= BYTE_BITS;
    }
  }
  return Buffer.from(bytes);
}

/** Code HOTP (RFC 4226) pour un compteur. */
export function hotp(secret: Buffer, counter: number): string {
  const message = Buffer.alloc(BYTE_BITS);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", secret).update(message).digest();
  const offset = digest[digest.length - 1]! & 0x0f; // hardcode-ok: troncature dynamique RFC 4226
  const binary = digest.readUInt32BE(offset) & 0x7fffffff; // hardcode-ok: troncature dynamique RFC 4226
  // hardcode-ok: base décimale des codes (technique)
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

/** Numéro du pas de temps (30 s) contenant cet instant. */
export function totpStep(nowMs: number): number {
  return Math.floor(nowMs / MS_PER_SECOND / TOTP_PERIOD_SECONDS);
}

export function totpCode(secret: Buffer, nowMs: number): string {
  return hotp(secret, totpStep(nowMs));
}

/** Code saisi débarrassé des espaces ; null s'il n'a pas la forme attendue. */
export function normalizeTotpCode(input: string): string | null {
  const code = input.replace(/\s/g, "");
  return new RegExp(`^\\d{${TOTP_DIGITS}}$`).test(code) ? code : null;
}

export interface TotpCheck {
  nowMs: number;
  /** Pas acceptés de part et d'autre du pas courant (décalage d'horloge du téléphone). */
  windowSteps: number;
  /** Dernier pas déjà utilisé (anti-rejeu) : seuls les pas strictement postérieurs sont acceptés. */
  lastStep: number | null;
}

/**
 * Pas de temps auquel correspond le code, ou null. Un code déjà utilisé (pas ≤ lastStep) est refusé, même s'il est
 * encore dans la fenêtre : il ne sert qu'une fois. Comparaison en temps constant.
 */
export function matchTotp(secret: Buffer, code: string, check: TotpCheck): number | null {
  const current = totpStep(check.nowMs);
  const given = Buffer.from(code);
  let matched: number | null = null;
  for (let step = current - check.windowSteps; step <= current + check.windowSteps; step++) {
    const expected = Buffer.from(hotp(secret, step));
    const equal = expected.length === given.length && timingSafeEqual(expected, given);
    if (equal && (check.lastStep === null || step > check.lastStep) && matched === null) matched = step;
  }
  return matched;
}

/** Lien otpauth:// lu par les applications d'authentification (contenu du QR code d'enrôlement). */
export function otpauthUri(issuer: string, account: string, secret: Buffer): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const query = new URLSearchParams({
    secret: base32Encode(secret),
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${query}`;
}
