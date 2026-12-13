/**
 * Normalisation commune des textes de recherche (véhicules, catalogue), identique à l'indexation et à la requête :
 * - minuscules, sans accents ni signes diacritiques (latin ; voyelles brèves et tatweel arabes) ;
 * - apostrophes supprimées sans espace (« d'admission » → « dadmission », comme on le tape souvent) ;
 * - variantes de lettres arabes unifiées (أ إ آ → ا, ة → ه, ى → ي) et article « ال » retiré en début de mot
 *   (« الفرامل » → « فرامل ») ;
 * - toute autre ponctuation → espace, espaces réduits.
 */
const DIACRITICS = /[̀-ًͯ-ٰٟـ]/g;
const APOSTROPHES = /['’ʼ`]/g;
const ARABIC_FOLDS: readonly [RegExp, string][] = [
  [/[أإآ]/g, "ا"],
  [/ة/g, "ه"],
  [/ى/g, "ي"],
];

// Article défini arabe en tête de mot, s'il reste au moins deux lettres après (« ال » + mot).
const ARABIC_ARTICLE = /^\u0627\u0644(?=\p{L}{2,})/u;

export function normalizeText(value: string): string {
  let text = value.normalize("NFD").replace(DIACRITICS, "").toLowerCase().replace(APOSTROPHES, "");
  for (const [pattern, replacement] of ARABIC_FOLDS) text = text.replace(pattern, replacement);
  return text
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((word) => word.replace(ARABIC_ARTICLE, ""))
    .join(" ");
}
