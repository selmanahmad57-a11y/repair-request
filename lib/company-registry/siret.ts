/**
 * SIRET (France) : 14 chiffres, clé de Luhn. Exception connue : les établissements de La Poste (SIREN 356000000),
 * dont la somme des chiffres est un multiple de 5.
 */
// hardcode-ok: longueur d'un SIRET (norme INSEE), technique
const SIRET_LENGTH = 14;
// hardcode-ok: SIREN de La Poste, exception documentée par l'INSEE à la clé de Luhn
const LA_POSTE_SIREN = "356000000";
// hardcode-ok: modulo de la règle La Poste (somme des chiffres multiple de 5)
const LA_POSTE_MODULO = 5;
// hardcode-ok: modulo de la clé de Luhn
const LUHN_MODULO = 10;
// hardcode-ok: au-delà de 9, un chiffre doublé est réduit de 9 (règle de Luhn)
const LUHN_REDUCE = 9;
// hardcode-ok: la clé de Luhn double un chiffre sur deux en partant de la droite
const LUHN_STEP = 2;

/** Espaces, points et tirets retirés (« 123 456 789 00012 » → « 12345678900012 »). */
export function normalizeSiret(raw: string): string {
  return raw.replace(/[\s. -]/g, "");
}

export function isValidSiret(siret: string): boolean {
  if (!new RegExp(`^\\d{${SIRET_LENGTH}}$`).test(siret)) return false;
  const digits = [...siret].map(Number);
  if (siret.startsWith(LA_POSTE_SIREN)) return digits.reduce((sum, d) => sum + d, 0) % LA_POSTE_MODULO === 0;
  const sum = digits
    .reverse()
    .map((digit, index) => {
      if (index % LUHN_STEP === 0) return digit;
      const doubled = digit * LUHN_STEP;
      return doubled > LUHN_REDUCE ? doubled - LUHN_REDUCE : doubled;
    })
    .reduce((total, d) => total + d, 0);
  return sum % LUHN_MODULO === 0;
}
