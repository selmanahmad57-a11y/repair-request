import { normalizeText } from "@/lib/text/normalize";

/**
 * F1 — marque et modèle saisis au clavier (champs à suggestions) : comparaison sans accents, sans casse ni
 * ponctuation (« citroen » trouve « Citroën », « mercedes benz » ou « mercedesbenz » trouvent « Mercedes-Benz »).
 * Partagé par le champ (suggestions) et par l'action serveur (saisie sans JavaScript).
 */
export interface NamedChoice {
  id: number;
  name: string;
}

const compact = (value: string) => normalizeText(value).replaceAll(" ", "");

/** Suggestions pour une saisie : d'abord les noms qui commencent par la saisie, puis ceux qui la contiennent. */
export function filterChoices<T extends NamedChoice>(choices: readonly T[], input: string): T[] {
  const query = compact(input);
  if (query === "") return [...choices];
  const starts: T[] = [];
  const contains: T[] = [];
  for (const choice of choices) {
    const name = compact(choice.name);
    if (name.startsWith(query)) starts.push(choice);
    else if (name.includes(query)) contains.push(choice);
  }
  return [...starts, ...contains];
}

/**
 * Choix désigné par une saisie libre : nom identique (aux accents et à la casse près), sinon seule suggestion
 * possible. Aucun choix si la saisie est vide ou ambiguë.
 */
export function matchChoice<T extends NamedChoice>(choices: readonly T[], input: string): T | undefined {
  const query = compact(input);
  if (query === "") return undefined;
  const exact = choices.find((choice) => compact(choice.name) === query);
  if (exact) return exact;
  const candidates = filterChoices(choices, input);
  return candidates.length === 1 ? candidates[0] : undefined;
}
