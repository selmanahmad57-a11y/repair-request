import { and, eq, ne, sql } from "drizzle-orm";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { catalogSearchEntries, searchMisses } from "@/lib/db/schema";
import { consumeRateLimit } from "@/lib/rate-limit";
import { normalizeText } from "@/lib/text/normalize";
import { redactPersonalData } from "@/lib/text/redact";
import type { Energy } from "@/lib/vehicles/selection";
import { filterCatalog, type CatalogItem } from "./applicability";
import { loadCatalog } from "./repository";

export interface CatalogSearchResult {
  type: "item" | "symptom";
  key: string;
  label: string;
  systemLabel: string;
  /** Synonyme qui a correspondu, s'il diffère du libellé (« pipe d'admission »), sinon null. */
  matchedTerm: string | null;
  /** Pour un symptôme : pièces probables compatibles avec le véhicule. */
  probableItems: Pick<CatalogItem, "key" | "label">[];
}

export interface CatalogSearchOutcome {
  /** Requête normalisée (vide si trop courte). */
  normalized: string;
  /** Vrai si la requête est sous la longueur minimale (aucune recherche faite). */
  tooShort: boolean;
  results: CatalogSearchResult[];
}

/**
 * Recherche dans le catalogue (F2), dans la langue de l'utilisateur, filtrée selon l'énergie du véhicule.
 * - Fautes de frappe : similarité de trigrammes (pg_trgm word_similarity) sur libellés et synonymes normalisés.
 * - Accents, casse, apostrophes : normalisation commune (lib/text/normalize.ts), identique à l'index.
 * - Phrases : un terme contenu dans la requête compte aussi (« la voiture tire à gauche » → « tire à gauche »).
 * - Les systèmes (rubriques) ne sont pas des résultats ; un symptôme apporte ses pièces probables.
 * Tous les seuils viennent de la configuration (search.*).
 */
export async function searchCatalog(raw: string, language: string, energy: Energy): Promise<CatalogSearchOutcome> {
  const config = getConfig();
  const [minLength, maxLength, minSimilarity, cutoff, reverseWeight, reverseMinLength, maxResults] = await Promise.all([
    config.getSetting("search.min_query_length"),
    config.getSetting("search.max_query_length"),
    config.getSetting("search.catalog_min_similarity"),
    config.getSetting("search.catalog_relative_cutoff"),
    config.getSetting("search.catalog_reverse_weight"),
    config.getSetting("search.catalog_reverse_min_length"),
    config.getSetting("search.catalog_max_results"),
  ]);
  const normalized = normalizeText(raw.slice(0, maxLength));
  if (normalized.length < minLength) return { normalized: "", tooShort: true, results: [] };

  const text = catalogSearchEntries.searchText;
  const score = sql<number>`greatest(
    word_similarity(${normalized}, ${text}),
    case when length(${text}) >= ${reverseMinLength} then word_similarity(${text}, ${normalized}) * ${reverseWeight} else 0 end
  )`;
  const scored = getDb()
    .select({
      entityType: catalogSearchEntries.entityType,
      entityId: catalogSearchEntries.entityId,
      term: catalogSearchEntries.term,
      isLabel: catalogSearchEntries.isLabel,
      score: score.as("score"),
    })
    .from(catalogSearchEntries)
    .where(and(eq(catalogSearchEntries.language, language), ne(catalogSearchEntries.entityType, "system")))
    .as("scored");
  // Meilleure correspondance par entrée (libellé préféré à égalité de score). Lancée en même temps que le chargement
  // du catalogue (indépendants) : un seul aller-retour vers la base au lieu de deux (§9 : suggestions < 300 ms).
  const matchedRows = getDb()
    .selectDistinctOn([scored.entityType, scored.entityId], {
      entityType: scored.entityType,
      entityId: scored.entityId,
      term: scored.term,
      isLabel: scored.isLabel,
      score: scored.score,
    })
    .from(scored)
    .where(sql`${scored.score} >= ${minSimilarity}`)
    .orderBy(scored.entityType, scored.entityId, sql`${scored.score} desc`, sql`${scored.isLabel} desc`);
  const [rows, catalog] = await Promise.all([matchedRows, loadCatalog(language)]);

  // Filtrage selon le véhicule, sur le catalogue de la langue (mêmes règles que la consultation).
  const systems = filterCatalog(catalog, energy);
  const applicable = new Map<string, CatalogSearchResult>();
  for (const system of systems) {
    for (const item of system.items) {
      applicable.set(`item:${item.id}`, { type: "item", key: item.key, label: item.label, systemLabel: system.label, matchedTerm: null, probableItems: [] });
    }
    for (const symptom of system.symptoms) {
      applicable.set(`symptom:${symptom.id}`, {
        type: "symptom",
        key: symptom.key,
        label: symptom.label,
        systemLabel: system.label,
        matchedTerm: null,
        probableItems: symptom.probableItems.map(({ key, label }) => ({ key, label })),
      });
    }
  }

  // Seuil relatif calculé sur tout le catalogue, avant le filtrage : une entrée réservée à une autre énergie
  // (« autonomie » pour un diesel) ne doit pas laisser passer des correspondances faibles à sa place.
  const best = rows.reduce((max, row) => Math.max(max, Number(row.score)), 0);
  const matches = rows
    .flatMap((row) => {
      const result = applicable.get(`${row.entityType}:${row.entityId}`);
      return result ? [{ ...result, matchedTerm: row.isLabel ? null : row.term, score: Number(row.score) }] : [];
    })
    .sort((a, b) => b.score - a.score || Number(a.matchedTerm !== null) - Number(b.matchedTerm !== null));
  const results = matches
    .filter((match) => match.score >= best * cutoff)
    .slice(0, maxResults)
    .map((match): CatalogSearchResult => ({
      type: match.type,
      key: match.key,
      label: match.label,
      systemLabel: match.systemLabel,
      matchedTerm: match.matchedTerm,
      probableItems: match.probableItems,
    }));
  return { normalized, tooShort: false, results };
}

export interface SearchMissContext {
  language: string;
  makeId: number | null;
  modelId: number | null;
  generationId: number | null;
  energy: Energy | null;
}

/**
 * Enregistre une recherche sans résultat (texte, langue, véhicule, date) pour enrichir le catalogue.
 * Avant l'écriture, ce qui ressemble à un e-mail, un téléphone ou une plaque (format du pays) est masqué.
 * Limité par adresse IP (search.miss_limit_*) : au-delà, rien n'est enregistré, la recherche fonctionne toujours.
 */
export async function recordSearchMiss(query: string, context: SearchMissContext, ip: string) {
  const config = getConfig();
  const [maxLength, limit, windowMinutes, countryCode] = await Promise.all([
    config.getSetting("search.max_query_length"),
    config.getSetting("search.miss_limit_per_ip"),
    config.getSetting("search.miss_limit_window_minutes"),
    config.getSetting("platform.default_country"),
  ]);
  if (!(await consumeRateLimit({ action: "catalog.search_miss", limit, windowMinutes }, ip))) return false;
  const { platePattern } = await config.getCountry(countryCode);
  const redacted = redactPersonalData(query.trim().slice(0, maxLength), platePattern);
  await getDb()
    .insert(searchMisses)
    .values({ query: redacted, normalizedQuery: normalizeText(redacted), ...context });
  return true;
}
