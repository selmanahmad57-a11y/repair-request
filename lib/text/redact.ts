/**
 * Masquage des données personnelles dans un texte libre avant de l'enregistrer (ex. recherches sans résultat) :
 * e-mails, numéros de téléphone et plaques d'immatriculation (format du pays, en configuration).
 * Conservateur : en cas de doute, on masque.
 */
export const REDACTED = { email: "[email]", phone: "[phone]", plate: "[plate]" } as const;

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
// Suite de chiffres avec séparateurs usuels (espace, point, tiret, parenthèses), préfixe international facultatif.
const PHONE_CANDIDATE = /(?:\+|\b00)?\d[\d\s.()-]*\d/g;
// hardcode-ok: longueur minimale d'un numéro de téléphone (norme E.164 : numéros nationaux d'au moins 8 chiffres)
const PHONE_MIN_DIGITS = 8;

/**
 * Expression de recherche dérivée de countries.plate_pattern (ancrée ^…$) : trouve une plaque au milieu d'un texte.
 * Pas de plaque juste après « / » (dimensions de pneus : « 205/55 R16 »).
 */
function platePattern(anchored: string): RegExp {
  const inner = anchored.replace(/^\^/, "").replace(/\$$/, "");
  return new RegExp(`(?<![\\p{L}\\p{N}/])(?:${inner})(?![\\p{L}\\p{N}])`, "giu");
}

export function redactPersonalData(text: string, platePatternAnchored: string): string {
  return text
    .replace(EMAIL, REDACTED.email)
    .replace(PHONE_CANDIDATE, (match) => (match.replace(/\D/g, "").length >= PHONE_MIN_DIGITS ? REDACTED.phone : match))
    .replace(platePattern(platePatternAnchored), REDACTED.plate);
}
