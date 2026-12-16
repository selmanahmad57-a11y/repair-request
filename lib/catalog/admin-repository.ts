import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { getDb } from "@/lib/db/client";
import {
  catalogSearchEntries,
  catalogSynonyms,
  catalogTranslations,
  itemVehicleRules,
  repairItems,
  repairSystems,
  searchMisses,
  symptomItems,
  symptoms,
  symptomVehicleRules,
} from "@/lib/db/schema";
import type { Energy } from "@/lib/vehicles/selection";
import type { EntryInput, EntryType } from "./admin-input";
import { buildEntryRows } from "./index-rows";

/**
 * Administration du catalogue (F9). Toute écriture marque l'entrée « gérée dans l'administration » (admin_edited_at) :
 * l'import du fichier ne la modifie plus. Chaque enregistrement est une seule transaction (db.batch), index de recherche
 * compris : la recherche voit immédiatement le nouveau libellé ou synonyme.
 */

const tables = { item: repairItems, symptom: symptoms } as const;

function labelJoin(type: "system" | EntryType, id: AnyPgColumn, language: string) {
  return and(eq(catalogTranslations.entityType, type), eq(catalogTranslations.entityId, id), eq(catalogTranslations.language, language));
}

export interface AdminSystem {
  id: number;
  key: string;
  label: string;
}

export async function listSystems(language: string): Promise<AdminSystem[]> {
  return getDb()
    .select({ id: repairSystems.id, key: repairSystems.key, label: catalogTranslations.label })
    .from(repairSystems)
    .innerJoin(catalogTranslations, labelJoin("system", repairSystems.id, language))
    .orderBy(asc(repairSystems.sortOrder));
}

export interface AdminEntrySummary {
  type: EntryType;
  id: number;
  key: string;
  systemId: number;
  label: string | null;
  active: boolean;
  adminEdited: boolean;
}

/** Toutes les entrées (actives ou non), libellé dans la langue de l'interface. */
export async function listEntries(language: string): Promise<AdminEntrySummary[]> {
  const db = getDb();
  const select = (type: EntryType) => {
    const table = tables[type];
    return db
      .select({
        id: table.id,
        key: table.key,
        systemId: table.systemId,
        label: catalogTranslations.label,
        active: table.active,
        adminEditedAt: table.adminEditedAt,
      })
      .from(table)
      .leftJoin(catalogTranslations, labelJoin(type, table.id, language))
      .orderBy(asc(table.sortOrder));
  };
  const [items, symptomRows] = await Promise.all([select("item"), select("symptom")]);
  const summary = (type: EntryType) => (row: (typeof items)[number]) => ({
    type,
    id: row.id,
    key: row.key,
    systemId: row.systemId,
    label: row.label,
    active: row.active,
    adminEdited: row.adminEditedAt !== null,
  });
  return [...symptomRows.map(summary("symptom")), ...items.map(summary("item"))];
}

export interface AdminEntry extends EntryInput {
  id: number;
  adminEditedAt: Date | null;
}

export async function getEntry(type: EntryType, id: number): Promise<AdminEntry | null> {
  const db = getDb();
  const table = tables[type];
  const [row] = await db.select().from(table).where(eq(table.id, id)).limit(1);
  if (!row) return null;
  const [translations, synonymRows, energies, links] = await Promise.all([
    db
      .select({ language: catalogTranslations.language, label: catalogTranslations.label })
      .from(catalogTranslations)
      .where(and(eq(catalogTranslations.entityType, type), eq(catalogTranslations.entityId, id))),
    db
      .select({ language: catalogSynonyms.language, term: catalogSynonyms.term })
      .from(catalogSynonyms)
      .where(and(eq(catalogSynonyms.entityType, type), eq(catalogSynonyms.entityId, id)))
      .orderBy(asc(catalogSynonyms.id)),
    type === "item"
      ? db.select({ energy: itemVehicleRules.energy }).from(itemVehicleRules).where(eq(itemVehicleRules.itemId, id))
      : db.select({ energy: symptomVehicleRules.energy }).from(symptomVehicleRules).where(eq(symptomVehicleRules.symptomId, id)),
    type === "symptom"
      ? db.select({ itemId: symptomItems.itemId }).from(symptomItems).where(eq(symptomItems.symptomId, id)).orderBy(asc(symptomItems.rank))
      : Promise.resolve([]),
  ]);
  const synonyms: Record<string, string[]> = {};
  for (const { language, term } of synonymRows) synonyms[language] = [...(synonyms[language] ?? []), term];
  return {
    type,
    id,
    key: row.key,
    systemId: row.systemId,
    active: row.active,
    adminEditedAt: row.adminEditedAt,
    labels: Object.fromEntries(translations.map((t) => [t.language, t.label])),
    synonyms,
    energies: energies.map((e) => e.energy as Energy),
    items: links.map((l) => l.itemId),
    urgent: "urgent" in row ? row.urgent : false,
  };
}

export async function keyExists(type: EntryType, key: string): Promise<boolean> {
  const table = tables[type];
  const rows = await getDb().select({ id: table.id }).from(table).where(eq(table.key, key)).limit(1);
  return rows.length > 0;
}

/**
 * Crée (id absent) ou modifie une entrée, avec ses traductions, synonymes, règles d'énergie, pièces probables et son
 * index de recherche, en une transaction. Si `resolveMiss` est donné, les recherches sans résultat ouvertes portant
 * ce texte normalisé sont marquées traitées dans la même transaction. Renvoie l'identifiant de l'entrée.
 */
export async function saveEntry(input: EntryInput, id: number | null, resolveMiss?: string): Promise<number> {
  const db = getDb();
  const table = tables[input.type];
  const tableName = input.type === "item" ? "repair_items" : "symptoms";
  // Identifiant réservé d'abord (séquence de la colonne identité) : toute l'écriture tient alors dans un seul batch.
  const entityId =
    id ??
    Number(
      (await db.execute<{ id: string }>(sql`select nextval(pg_get_serial_sequence(${tableName}, 'id')) as id`)).rows[0]?.id,
    );
  const { translations, synonyms, searchEntries } = buildEntryRows({
    type: input.type,
    id: entityId,
    labels: input.labels,
    synonyms: input.synonyms,
  });
  const byEntity = <T extends typeof catalogTranslations | typeof catalogSynonyms | typeof catalogSearchEntries>(t: T) =>
    and(eq(t.entityType, input.type), eq(t.entityId, entityId));

  const write =
    id === null
      ? db
          .insert(table)
          .overridingSystemValue()
          .values({
            id: entityId,
            key: input.key,
            systemId: input.systemId,
            active: input.active,
            ...(input.type === "symptom" ? { urgent: input.urgent } : {}),
            sortOrder: sql`(select coalesce(max(sort_order), 0) + 1 from ${table})`,
            adminEditedAt: sql`now()`,
          })
      : db
          .update(table)
          .set({
            systemId: input.systemId,
            active: input.active,
            ...(input.type === "symptom" ? { urgent: input.urgent } : {}),
            adminEditedAt: sql`now()`,
          })
          .where(eq(table.id, id));

  const rules =
    input.type === "item"
      ? [
          db.delete(itemVehicleRules).where(eq(itemVehicleRules.itemId, entityId)),
          ...(input.energies.length
            ? [db.insert(itemVehicleRules).values(input.energies.map((energy) => ({ itemId: entityId, energy })))]
            : []),
        ]
      : [
          db.delete(symptomVehicleRules).where(eq(symptomVehicleRules.symptomId, entityId)),
          ...(input.energies.length
            ? [db.insert(symptomVehicleRules).values(input.energies.map((energy) => ({ symptomId: entityId, energy })))]
            : []),
          db.delete(symptomItems).where(eq(symptomItems.symptomId, entityId)),
          db.insert(symptomItems).values(input.items.map((itemId, rank) => ({ symptomId: entityId, itemId, rank }))),
        ];

  await db.batch([
    write,
    db.delete(catalogTranslations).where(byEntity(catalogTranslations)),
    db.delete(catalogSynonyms).where(byEntity(catalogSynonyms)),
    db.delete(catalogSearchEntries).where(byEntity(catalogSearchEntries)),
    db.insert(catalogTranslations).values(translations),
    ...(synonyms.length ? [db.insert(catalogSynonyms).values(synonyms)] : []),
    db.insert(catalogSearchEntries).values(searchEntries),
    ...rules,
    ...(resolveMiss !== undefined
      ? [
          db
            .update(searchMisses)
            .set({ resolvedAt: sql`now()` })
            .where(and(eq(searchMisses.normalizedQuery, resolveMiss), isNull(searchMisses.resolvedAt))),
        ]
      : []),
  ]);
  return entityId;
}

export interface OpenMiss {
  normalizedQuery: string;
  /** Saisie la plus récente (déjà masquée : e-mail, téléphone, plaque). */
  example: string;
  /** Langue de la saisie la plus récente. */
  language: string;
  languages: string[];
  count: number;
  lastSeen: Date;
}

/** Recherches sans résultat non traitées, regroupées par texte normalisé, les plus fréquentes d'abord. */
export async function listOpenMisses(limit: number, normalizedQuery?: string): Promise<OpenMiss[]> {
  const rows = await getDb()
    .select({
      normalizedQuery: searchMisses.normalizedQuery,
      example: sql<string>`(array_agg(${searchMisses.query} order by ${searchMisses.createdAt} desc))[1]`,
      language: sql<string>`(array_agg(${searchMisses.language} order by ${searchMisses.createdAt} desc))[1]`,
      languages: sql<string[]>`array_agg(distinct ${searchMisses.language})`,
      count: sql<number>`count(*)::int`,
      lastSeen: sql<string>`max(${searchMisses.createdAt})`,
    })
    .from(searchMisses)
    .where(
      and(isNull(searchMisses.resolvedAt), normalizedQuery !== undefined ? eq(searchMisses.normalizedQuery, normalizedQuery) : undefined),
    )
    .groupBy(searchMisses.normalizedQuery)
    .orderBy(desc(sql`count(*)`), desc(sql`max(${searchMisses.createdAt})`))
    .limit(limit);
  return rows.map((row) => ({ ...row, lastSeen: new Date(row.lastSeen) }));
}

/** Marque traitées (ignorées) les recherches ouvertes portant ce texte normalisé. */
export async function resolveMisses(normalizedQuery: string): Promise<void> {
  await getDb()
    .update(searchMisses)
    .set({ resolvedAt: sql`now()` })
    .where(and(eq(searchMisses.normalizedQuery, normalizedQuery), isNull(searchMisses.resolvedAt)));
}
