/**
 * Normalisation du texte de recherche des véhicules, partagée par l'import (index) et la recherche (requête) :
 * minuscules, sans accents ni signes diacritiques (latin et arabe), ponctuation → espace,
 * chiffres romains isolés convertis en chiffres (« Clio IV » → « clio 4 »).
 */
import type { Energy } from "./selection";

const ROMAN_TO_DIGITS: Readonly<Record<string, string>> = {
  i: "1",
  ii: "2",
  iii: "3",
  iv: "4",
  v: "5",
  vi: "6",
  vii: "7",
  viii: "8",
  ix: "9",
  x: "10",
};

// Diacritiques latins (U+0300–U+036F) et voyelles brèves / tatweel arabes (U+064B–U+065F, U+0670, U+0640).
const DIACRITICS = /[̀-ًͯ-ٰٟـ]/g;

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(DIACRITICS, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((token) => ROMAN_TO_DIGITS[token] ?? token)
    .join(" ");
}

export interface ParsedVehicleQuery {
  /** Texte à comparer à l'index (sans les mots d'énergie, cylindrées ni puissances). */
  text: string;
  /** Énergie reconnue dans la requête (« diesel », « dCi », « ديزل »…), sinon null. */
  energy: Energy | null;
  /** Nombres de la requête (« 4 », « 208 ») : un résultat doit les contenir. */
  numbers: string[];
}

// Cylindrées (« 1.5 », « 2,0 ») et puissances (« 110ch », « 90 cv », « 130hp », « 100 kW ») : ignorées pour le modèle.
const DISPLACEMENT = /\b\d+[.,]\d+\b/g;
const POWER = /\b\d+\s*(?:ch|cv|hp|ps|kw)\b/giu;

/** Vrai si a et b diffèrent d'au plus une opération (insertion, suppression, substitution ou inversion de deux lettres). */
export function isOneEditAway(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    // hardcode-ok: inversion de deux lettres adjacentes (algorithme, sans signification métier)
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

export interface ParseOptions {
  /** Longueur minimale d'un mot pour tolérer une faute de frappe sur un mot d'énergie (« disel »). */
  typoMinLength: number;
}

function findEnergy(token: string, energyTerms: ReadonlyMap<string, Energy>, options: ParseOptions): Energy | undefined {
  const exact = energyTerms.get(token);
  if (exact || token.length < options.typoMinLength || /\d/.test(token)) return exact;
  for (const [term, energy] of energyTerms) {
    if (term.length >= options.typoMinLength && isOneEditAway(token, term)) return energy;
  }
  return undefined;
}

export function parseVehicleQuery(
  raw: string,
  energyTerms: ReadonlyMap<string, Energy>,
  options: ParseOptions,
): ParsedVehicleQuery {
  const tokens = normalizeSearchText(raw.replace(DISPLACEMENT, " ").replace(POWER, " ")).split(" ").filter(Boolean);
  let energy: Energy | null = null;
  const rest: string[] = [];
  for (const token of tokens) {
    const match = findEnergy(token, energyTerms, options);
    if (match) energy ??= match;
    else rest.push(token);
  }
  return { text: rest.join(" "), energy, numbers: rest.filter((token) => /^\d+$/.test(token)) };
}

/** Vrai si le texte indexé contient chacun des nombres demandés comme mot entier. */
export function containsAllNumbers(searchText: string, numbers: readonly string[]): boolean {
  const tokens = new Set(searchText.split(" "));
  return numbers.every((number) => tokens.has(number));
}

/** Texte indexé d'un véhicule : marque + modèle + génération (sans répéter le modèle). */
export function vehicleSearchText(makeName: string, modelName: string, generationName: string | null): string {
  const model = normalizeSearchText(modelName);
  const parts = [normalizeSearchText(makeName), model];
  if (generationName !== null) {
    const generation = normalizeSearchText(generationName);
    parts.push(generation.startsWith(model) ? generation.slice(model.length).trim() : generation);
  }
  return parts.filter(Boolean).join(" ");
}
