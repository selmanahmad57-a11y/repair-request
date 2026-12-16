import { normalizeText } from "@/lib/text/normalize";

/**
 * Mots vides de la recherche du catalogue (F2, paramètre search.stop_words) : « ça grince quand je freine » cherche
 * « grince freine ». Les mots sont normalisés comme l'index (accents, casse, apostrophes : « c'est » → « cest »).
 */
export function stopWordSet(words: readonly string[]): Set<string> {
  return new Set(words.flatMap((word) => normalizeText(word).split(" ").filter(Boolean)));
}

/** Texte normalisé sans ses mots vides. */
export function removeStopWords(normalized: string, stopWords: ReadonlySet<string>): string {
  return normalized
    .split(" ")
    .filter((word) => word && !stopWords.has(word))
    .join(" ");
}

/**
 * Motif PostgreSQL (regexp_replace, drapeau « g ») qui retire les mots vides d'un texte normalisé encadré d'espaces :
 * même résultat que removeStopWords, appliqué aux libellés et synonymes de l'index sans le reconstruire.
 * null s'il n'y a aucun mot vide.
 */
export function stopWordPattern(stopWords: ReadonlySet<string>): string | null {
  if (stopWords.size === 0) return null;
  const alternatives = [...stopWords].map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return ` (?:${alternatives.join("|")})(?= )`;
}
