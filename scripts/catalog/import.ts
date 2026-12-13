/**
 * Charge le catalogue de pannes (F2) depuis scripts/catalog/catalog.json dans la base.
 * Idempotent : systèmes, pièces et symptômes mis à jour par clé ; ceux qui ont disparu du fichier sont désactivés
 * (jamais supprimés : des demandes pourront y faire référence). Traductions, synonymes, liens symptôme → pièces
 * règles de filtrage et index de recherche sont remplacés en une seule transaction.
 *
 * Usage : pnpm catalog:import
 */
import { config as loadEnv } from "dotenv";
import { inArray, notInArray, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/lib/db/client");
const schema = await import("@/lib/db/schema");
const { normalizeText } = await import("@/lib/text/normalize");
const { readCatalog } = await import("./lib/data");

const {
  catalogSearchEntries,
  catalogSynonyms,
  catalogTranslations,
  itemVehicleRules,
  repairItems,
  repairSystems,
  symptomItems,
  symptomVehicleRules,
  symptoms,
} = schema;

const catalog = readCatalog();
const db = getDb();

function excluded(columns: Record<string, PgColumn>): Record<string, SQL> {
  return Object.fromEntries(Object.entries(columns).map(([k, column]) => [k, sql.raw(`excluded."${column.name}"`)]));
}

async function idsByKey(table: typeof repairSystems | typeof repairItems | typeof symptoms, keys: string[]) {
  const rows = await db.select({ id: table.id, key: table.key }).from(table).where(inArray(table.key, keys));
  return new Map(rows.map((row) => [row.key, row.id]));
}

// 1. Systèmes
await db
  .insert(repairSystems)
  .values(catalog.systems.map((s, index) => ({ key: s.key, sortOrder: index, active: true })))
  .onConflictDoUpdate({ target: repairSystems.key, set: excluded({ sortOrder: repairSystems.sortOrder, active: repairSystems.active }) });
const systemIds = await idsByKey(repairSystems, catalog.systems.map((s) => s.key));

// 2. Pièces et prestations
await db
  .insert(repairItems)
  .values(catalog.items.map((it, index) => ({ key: it.key, systemId: systemIds.get(it.system)!, sortOrder: index, active: true })))
  .onConflictDoUpdate({
    target: repairItems.key,
    set: excluded({ systemId: repairItems.systemId, sortOrder: repairItems.sortOrder, active: repairItems.active }),
  });
const itemIds = await idsByKey(repairItems, catalog.items.map((it) => it.key));

// 3. Symptômes
await db
  .insert(symptoms)
  .values(catalog.symptoms.map((s, index) => ({ key: s.key, systemId: systemIds.get(s.system)!, sortOrder: index, active: true })))
  .onConflictDoUpdate({
    target: symptoms.key,
    set: excluded({ systemId: symptoms.systemId, sortOrder: symptoms.sortOrder, active: symptoms.active }),
  });
const symptomIds = await idsByKey(symptoms, catalog.symptoms.map((s) => s.key));

// 4. Traductions, synonymes, liens et règles : remplacés en bloc, dans une transaction.
type Entity = "system" | "item" | "symptom";
const entries: { type: Entity; id: number; labels: Record<string, string>; synonyms: Record<string, string[]> }[] = [
  ...catalog.systems.map((s) => ({ type: "system" as const, id: systemIds.get(s.key)!, labels: s.labels, synonyms: {} })),
  ...catalog.items.map((it) => ({ type: "item" as const, id: itemIds.get(it.key)!, labels: it.labels, synonyms: it.synonyms })),
  ...catalog.symptoms.map((s) => ({ type: "symptom" as const, id: symptomIds.get(s.key)!, labels: s.labels, synonyms: s.synonyms })),
];
const translationRows = entries.flatMap((entry) =>
  Object.entries(entry.labels).map(([language, label]) => ({ entityType: entry.type, entityId: entry.id, language, label })),
);
// Synonymes dédoublonnés après normalisation (accents, casse) ; le libellé lui-même n'est pas répété.
const synonymRows = entries.flatMap((entry) =>
  Object.entries(entry.synonyms).flatMap(([language, terms]) => {
    const label = normalizeText(entry.labels[language] ?? "");
    const seen = new Set<string>();
    return terms.flatMap((term) => {
      const normalized = normalizeText(term);
      if (!normalized || normalized === label || seen.has(normalized)) return [];
      seen.add(normalized);
      return [{ entityType: entry.type, entityId: entry.id, language, term: term.trim() }];
    });
  }),
);
// Index de recherche : libellés + synonymes, texte normalisé.
const searchRows = [
  ...translationRows.map((row) => ({ ...row, term: row.label, isLabel: true })),
  ...synonymRows.map((row) => ({ ...row, label: row.term, isLabel: false })),
].map(({ entityType, entityId, language, term, isLabel }) => ({
  entityType,
  entityId,
  language,
  term,
  isLabel,
  searchText: normalizeText(term),
}));
const linkRows = catalog.symptoms.flatMap((s) =>
  s.items.map((key, rank) => ({ symptomId: symptomIds.get(s.key)!, itemId: itemIds.get(key)!, rank })),
);
const itemRuleRows = catalog.items.flatMap((it) => it.energies.map((energy) => ({ itemId: itemIds.get(it.key)!, energy })));
const symptomRuleRows = catalog.symptoms.flatMap((s) =>
  s.energies.map((energy) => ({ symptomId: symptomIds.get(s.key)!, energy })),
);

await db.batch([
  db.delete(catalogTranslations),
  db.delete(catalogSynonyms),
  db.delete(catalogSearchEntries),
  db.delete(symptomItems),
  db.delete(itemVehicleRules),
  db.delete(symptomVehicleRules),
  db.insert(catalogTranslations).values(translationRows),
  ...(synonymRows.length ? [db.insert(catalogSynonyms).values(synonymRows)] : []),
  db.insert(catalogSearchEntries).values(searchRows),
  db.insert(symptomItems).values(linkRows),
  ...(itemRuleRows.length ? [db.insert(itemVehicleRules).values(itemRuleRows)] : []),
  ...(symptomRuleRows.length ? [db.insert(symptomVehicleRules).values(symptomRuleRows)] : []),
]);

// 5. Désactivation de ce qui a disparu du fichier
await db.update(repairSystems).set({ active: false }).where(notInArray(repairSystems.key, [...systemIds.keys()]));
await db.update(repairItems).set({ active: false }).where(notInArray(repairItems.key, [...itemIds.keys()]));
await db.update(symptoms).set({ active: false }).where(notInArray(symptoms.key, [...symptomIds.keys()]));

console.log(
  `Catalogue OK (v${catalog.version}) : ${catalog.systems.length} systèmes, ${catalog.items.length} pièces, ` +
    `${catalog.symptoms.length} symptômes, ${translationRows.length} libellés, ${synonymRows.length} synonymes, ${searchRows.length} entrées de recherche.`,
);
