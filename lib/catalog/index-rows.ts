import { normalizeText } from "@/lib/text/normalize";

export type CatalogEntityType = "system" | "item" | "symptom";

export interface CatalogEntryText {
  type: CatalogEntityType;
  id: number;
  /** Libellé par langue. */
  labels: Record<string, string>;
  /** Synonymes par langue. */
  synonyms: Record<string, string[]>;
  /** Système seulement : exemples de la tuile du thème, par langue. */
  examples?: Record<string, string[]>;
}

/**
 * Lignes à écrire pour une entrée du catalogue : traductions, synonymes et index de recherche (F2).
 * Partagé par l'import (scripts/catalog/import.ts) et l'administration, pour un index identique.
 * Synonymes dédoublonnés après normalisation (accents, casse) ; un synonyme égal au libellé n'est pas répété.
 */
export function buildEntryRows(entry: CatalogEntryText) {
  const translations = Object.entries(entry.labels).map(([language, label]) => ({
    entityType: entry.type,
    entityId: entry.id,
    language,
    label: label.trim(),
    examples: (entry.examples?.[language] ?? []).map((example) => example.trim()),
  }));
  const synonyms = Object.entries(entry.synonyms).flatMap(([language, terms]) => {
    const label = normalizeText(entry.labels[language] ?? "");
    const seen = new Set<string>();
    return terms.flatMap((term) => {
      const normalized = normalizeText(term);
      if (!normalized || normalized === label || seen.has(normalized)) return [];
      seen.add(normalized);
      return [{ entityType: entry.type, entityId: entry.id, language, term: term.trim() }];
    });
  });
  const searchEntries = [
    ...translations.map((row) => ({ ...row, term: row.label, isLabel: true })),
    ...synonyms.map((row) => ({ ...row, isLabel: false })),
  ].map(({ entityType, entityId, language, term, isLabel }) => ({
    entityType,
    entityId,
    language,
    term,
    isLabel,
    searchText: normalizeText(term),
  }));
  return { translations, synonyms, searchEntries };
}
