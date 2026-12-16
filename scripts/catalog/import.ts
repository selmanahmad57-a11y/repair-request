/**
 * Charge le catalogue de pannes (F2) depuis scripts/catalog/catalog.json dans la base.
 * Idempotent : systèmes, pièces et symptômes mis à jour par clé ; ceux qui ont disparu du fichier sont désactivés
 * (jamais supprimés : des demandes pourront y faire référence). Traductions, synonymes, liens symptôme → pièces
 * règles de filtrage et index de recherche sont remplacés en une seule transaction.
 * Les pièces et symptômes créés ou modifiés dans l'administration (admin_edited_at) ne sont jamais touchés :
 * la base fait alors foi pour eux, même si leur clé figure dans le fichier.
 *
 * Usage : pnpm catalog:import
 */
import { config as loadEnv } from "dotenv";
import { and, eq, inArray, isNotNull, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/lib/db/client");
const schema = await import("@/lib/db/schema");
const { buildEntryRows } = await import("@/lib/catalog/index-rows");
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

// Entrées gérées dans l'administration (y compris celles qui ne figurent pas dans le fichier) : exclues de l'import.
const adminItems = await db
  .select({ id: repairItems.id, key: repairItems.key })
  .from(repairItems)
  .where(isNotNull(repairItems.adminEditedAt));
const adminSymptoms = await db
  .select({ id: symptoms.id, key: symptoms.key })
  .from(symptoms)
  .where(isNotNull(symptoms.adminEditedAt));
const adminItemKeys = new Set(adminItems.map((r) => r.key));
const adminSymptomKeys = new Set(adminSymptoms.map((r) => r.key));
const adminItemIds = adminItems.map((r) => r.id);
const adminSymptomIds = adminSymptoms.map((r) => r.id);
const fileItems = catalog.items.filter((it) => !adminItemKeys.has(it.key));
const fileSymptoms = catalog.symptoms.filter((s) => !adminSymptomKeys.has(s.key));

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
  .values(catalog.systems.map((s, index) => ({ key: s.key, sortOrder: index, active: true, icon: s.icon })))
  .onConflictDoUpdate({
    target: repairSystems.key,
    set: excluded({ sortOrder: repairSystems.sortOrder, active: repairSystems.active, icon: repairSystems.icon }),
  });
const systemIds = await idsByKey(repairSystems, catalog.systems.map((s) => s.key));

// 2. Pièces et prestations
await db
  .insert(repairItems)
  .values(catalog.items.map((it, index) => ({ key: it.key, systemId: systemIds.get(it.system)!, sortOrder: index, active: true })))
  .onConflictDoUpdate({
    target: repairItems.key,
    set: excluded({ systemId: repairItems.systemId, sortOrder: repairItems.sortOrder, active: repairItems.active }),
    setWhere: isNull(repairItems.adminEditedAt),
  });
const itemIds = await idsByKey(repairItems, catalog.items.map((it) => it.key));

// 3. Symptômes
await db
  .insert(symptoms)
  .values(
    catalog.symptoms.map((s, index) => ({ key: s.key, systemId: systemIds.get(s.system)!, sortOrder: index, active: true, urgent: s.urgent })),
  )
  .onConflictDoUpdate({
    target: symptoms.key,
    set: excluded({ systemId: symptoms.systemId, sortOrder: symptoms.sortOrder, active: symptoms.active, urgent: symptoms.urgent }),
    setWhere: isNull(symptoms.adminEditedAt),
  });
const symptomIds = await idsByKey(symptoms, catalog.symptoms.map((s) => s.key));

// 4. Traductions, synonymes, liens et règles : remplacés en bloc, dans une transaction (hors entrées de l'administration).
const rows = [
  ...catalog.systems.map((s) => buildEntryRows({ type: "system", id: systemIds.get(s.key)!, labels: s.labels, synonyms: s.synonyms, examples: s.examples })),
  ...fileItems.map((it) => buildEntryRows({ type: "item", id: itemIds.get(it.key)!, labels: it.labels, synonyms: it.synonyms })),
  ...fileSymptoms.map((s) =>
    buildEntryRows({ type: "symptom", id: symptomIds.get(s.key)!, labels: s.labels, synonyms: s.synonyms }),
  ),
];
const translationRows = rows.flatMap((r) => r.translations);
const synonymRows = rows.flatMap((r) => r.synonyms);
const searchRows = rows.flatMap((r) => r.searchEntries);
const linkRows = fileSymptoms.flatMap((s) =>
  s.items.map((key, rank) => ({ symptomId: symptomIds.get(s.key)!, itemId: itemIds.get(key)!, rank })),
);
const itemRuleRows = fileItems.flatMap((it) => it.energies.map((energy) => ({ itemId: itemIds.get(it.key)!, energy })));
const symptomRuleRows = fileSymptoms.flatMap((s) =>
  s.energies.map((energy) => ({ symptomId: symptomIds.get(s.key)!, energy })),
);

/** Lignes de traduction, synonyme ou index qui appartiennent à l'import (pas à l'administration). */
function importOwned(table: { entityType: PgColumn; entityId: PgColumn }) {
  return or(
    eq(table.entityType, "system"),
    and(eq(table.entityType, "item"), notInArray(table.entityId, adminItemIds)),
    and(eq(table.entityType, "symptom"), notInArray(table.entityId, adminSymptomIds)),
  );
}

await db.batch([
  db.delete(catalogTranslations).where(importOwned(catalogTranslations)),
  db.delete(catalogSynonyms).where(importOwned(catalogSynonyms)),
  db.delete(catalogSearchEntries).where(importOwned(catalogSearchEntries)),
  db.delete(symptomItems).where(notInArray(symptomItems.symptomId, adminSymptomIds)),
  db.delete(itemVehicleRules).where(notInArray(itemVehicleRules.itemId, adminItemIds)),
  db.delete(symptomVehicleRules).where(notInArray(symptomVehicleRules.symptomId, adminSymptomIds)),
  db.insert(catalogTranslations).values(translationRows),
  ...(synonymRows.length ? [db.insert(catalogSynonyms).values(synonymRows)] : []),
  db.insert(catalogSearchEntries).values(searchRows),
  db.insert(symptomItems).values(linkRows),
  ...(itemRuleRows.length ? [db.insert(itemVehicleRules).values(itemRuleRows)] : []),
  ...(symptomRuleRows.length ? [db.insert(symptomVehicleRules).values(symptomRuleRows)] : []),
]);

// 5. Désactivation de ce qui a disparu du fichier
await db.update(repairSystems).set({ active: false }).where(notInArray(repairSystems.key, [...systemIds.keys()]));
await db
  .update(repairItems)
  .set({ active: false })
  .where(and(notInArray(repairItems.key, [...itemIds.keys()]), isNull(repairItems.adminEditedAt)));
await db
  .update(symptoms)
  .set({ active: false })
  .where(and(notInArray(symptoms.key, [...symptomIds.keys()]), isNull(symptoms.adminEditedAt)));

const skipped = [...adminItemKeys, ...adminSymptomKeys].filter((key) => itemIds.has(key) || symptomIds.has(key));
if (skipped.length > 0) console.log(`Entrées gérées dans l'administration, non importées : ${skipped.join(", ")}`);
console.log(
  `Catalogue OK (v${catalog.version}) : ${catalog.systems.length} systèmes, ${fileItems.length} pièces, ` +
    `${fileSymptoms.length} symptômes, ${translationRows.length} libellés, ${synonymRows.length} synonymes, ${searchRows.length} entrées de recherche.`,
);
