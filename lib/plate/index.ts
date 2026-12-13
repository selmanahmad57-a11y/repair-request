import { getServerEnv } from "@/lib/env";
import { decryptPlate, encryptPlate } from "./crypto";

export { checkPlate, normalizePlate, type PlateCheck } from "./format";

const key = () => Buffer.from(getServerEnv().PLATE_ENCRYPTION_KEY, "base64");

/** Chiffre la plaque avec la clé de l'environnement (PLATE_ENCRYPTION_KEY). */
export function sealPlate(plate: string): string {
  return encryptPlate(plate, key());
}

/** Déchiffre une plaque stockée. Réservé aux garages destinataires (F5) : jamais affichée ailleurs, jamais loggée. */
export function openPlate(stored: string): string {
  return decryptPlate(stored, key());
}
