import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Chiffrement de la plaque (règle 3 : chiffrée en base). AES-256-GCM, authentifié.
 * Format stocké : « v1:<id de clé>:<iv>:<tag>:<chiffré> » (base64url).
 * - « v1 » : version du format ;
 * - id de clé : permet de changer de clé sans perdre les anciennes plaques. On chiffre toujours avec la clé
 *   active ; on déchiffre avec la clé dont l'id figure dans la valeur stockée (clé active ou ancienne clé).
 * Les clés viennent de l'environnement (lib/env). Ne jamais logger la plaque ni une clé.
 */
const ALGORITHM = "aes-256-gcm";
const FORMAT = "v1";
// hardcode-ok: taille d'IV recommandée pour GCM (technique)
const IV_BYTES = 12;

export interface PlateKeyring {
  /** Clé utilisée pour chiffrer. */
  active: { id: string; key: Buffer };
  /** Toutes les clés connues (active comprise), par id : servent au déchiffrement. */
  keys: ReadonlyMap<string, Buffer>;
}

export function encryptPlate(plate: string, keyring: PlateKeyring): string {
  const { id, key } = keyring.active;
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plate, "utf8"), cipher.final()]);
  return [FORMAT, id, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(":");
}

/** Id de la clé qui a chiffré cette valeur (sans la déchiffrer). */
export function plateKeyId(stored: string): string {
  const [format, keyId] = stored.split(":");
  if (format !== FORMAT || !keyId) throw new Error("Format de plaque chiffrée inconnu");
  return keyId;
}

export function decryptPlate(stored: string, keyring: PlateKeyring): string {
  const [format, keyId, iv, tag, encrypted, ...extra] = stored.split(":");
  if (format !== FORMAT || !keyId || !iv || !tag || encrypted === undefined || extra.length > 0) {
    throw new Error("Format de plaque chiffrée inconnu");
  }
  const key = keyring.keys.get(keyId);
  if (!key) throw new Error(`Clé de plaque inconnue : ${keyId}`);
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, "base64url")), decipher.final()]).toString("utf8");
}

/** Rechiffre avec la clé active (rotation) ; renvoie la valeur inchangée si elle l'utilise déjà. */
export function rewrapPlate(stored: string, keyring: PlateKeyring): string {
  return plateKeyId(stored) === keyring.active.id ? stored : encryptPlate(decryptPlate(stored, keyring), keyring);
}
