import { getServerEnv } from "@/lib/env";
import { decryptPlate, encryptPlate, type PlateKeyring } from "./crypto";

export { checkPlate, normalizePlate, type PlateCheck } from "./format";

let keyring: PlateKeyring | undefined;

/** Trousseau construit depuis l'environnement : clé active + anciennes clés (rotation). */
export function getPlateKeyring(): PlateKeyring {
  if (!keyring) {
    const env = getServerEnv();
    const active = { id: env.PLATE_ENCRYPTION_KEY_ID, key: Buffer.from(env.PLATE_ENCRYPTION_KEY, "base64") };
    const keys = new Map<string, Buffer>(
      env.PLATE_ENCRYPTION_PREVIOUS_KEYS.map(({ id, key }) => [id, Buffer.from(key, "base64")]),
    );
    keys.set(active.id, active.key);
    keyring = { active, keys };
  }
  return keyring;
}

/** Chiffre la plaque avec la clé active. */
export function sealPlate(plate: string): string {
  return encryptPlate(plate, getPlateKeyring());
}

/**
 * Jeton d'accès d'une demande, chiffré avec le même trousseau (AES-256-GCM, rotation des clés) : permet de remettre le
 * lien de suivi dans les notifications suivantes (expiration, réponses). La recherche se fait toujours par l'empreinte.
 */
export function sealAccessToken(token: string): string {
  return encryptPlate(token, getPlateKeyring());
}

export function openAccessToken(stored: string): string {
  return decryptPlate(stored, getPlateKeyring());
}

/** Déchiffre une plaque stockée. Réservé aux garages destinataires (F5) : jamais affichée ailleurs, jamais loggée. */
export function openPlate(stored: string): string {
  return decryptPlate(stored, getPlateKeyring());
}

/**
 * Secret de seconde authentification d'un administrateur (TOTP), chiffré avec le même trousseau (AES-256-GCM,
 * rotation des clés). Jamais loggé.
 */
export function sealSecret(secret: Buffer): string {
  return encryptPlate(secret.toString("base64"), getPlateKeyring());
}

export function openSecret(stored: string): Buffer {
  return Buffer.from(decryptPlate(stored, getPlateKeyring()), "base64");
}
