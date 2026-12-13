import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Chiffrement de la plaque (règle 3 : chiffrée en base). AES-256-GCM, authentifié.
 * Format stocké : « v1:<iv>:<tag>:<chiffré> » en base64url — le préfixe de version permet une rotation de clé.
 * La clé vient de PLATE_ENCRYPTION_KEY (lib/env). Ne jamais logger la plaque ni la clé.
 */
const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";
// hardcode-ok: taille d'IV recommandée pour GCM (technique)
const IV_BYTES = 12;

export function encryptPlate(plate: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plate, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), encrypted].map((part) => (typeof part === "string" ? part : part.toString("base64url"))).join(":");
}

export function decryptPlate(stored: string, key: Buffer): string {
  const [version, iv, tag, encrypted] = stored.split(":");
  if (version !== VERSION || !iv || !tag || encrypted === undefined) throw new Error("Format de plaque chiffrée inconnu");
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, "base64url")), decipher.final()]).toString("utf8");
}
