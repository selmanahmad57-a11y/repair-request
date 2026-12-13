/**
 * Plaque d'immatriculation : normalisation et validation selon le format du pays
 * (expression régulière `countries.plate_pattern`, jamais dans le code).
 */

/** Majuscules, espaces superflus retirés : « ab-123-cd » → « AB-123-CD », « 1234  ab 49 » → « 1234 AB 49 ». */
export function normalizePlate(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, " ");
}

export type PlateCheck = { ok: true; plate: string } | { ok: false };

export function checkPlate(raw: string, platePattern: string): PlateCheck {
  const plate = normalizePlate(raw);
  return new RegExp(platePattern, "u").test(plate) ? { ok: true, plate } : { ok: false };
}
