import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  varchar,
} from "drizzle-orm/pg-core";
import { languages } from "./languages";
import { vehicleEnergy, vehicleGenerations, vehicleMakes, vehicleModels } from "./vehicles";

/**
 * Catalogue de pannes (F2), à 3 niveaux : système › pièce / prestation › symptôme.
 * Chargé par `pnpm catalog:import` depuis scripts/catalog/catalog.json (jamais dans le code), puis enrichi
 * dans l'administration (S7).
 * Chaque ligne a une clé stable (« egr_valve ») : l'import met à jour par clé et désactive ce qui disparaît
 * (jamais de suppression : des demandes pourront y faire référence).
 */
export const repairSystems = pgTable("repair_systems", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  key: varchar("key", { length: 64 }).notNull().unique(),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  /** Icône de la tuile du thème (étape « panne ») : un nom de lib/catalog/icons.ts. */
  icon: varchar("icon", { length: 32 }).notNull().default("wrench"),
});

export const repairItems = pgTable(
  "repair_items",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    key: varchar("key", { length: 64 }).notNull().unique(),
    systemId: integer("system_id")
      .notNull()
      .references(() => repairSystems.id),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    /** Créée ou modifiée dans l'administration (S7) : l'import ne la modifie ni ne la désactive plus. */
    adminEditedAt: timestamp("admin_edited_at", { withTimezone: true }),
  },
  (table) => [index("repair_items_system_idx").on(table.systemId)],
);

export const symptoms = pgTable(
  "symptoms",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    key: varchar("key", { length: 64 }).notNull().unique(),
    systemId: integer("system_id")
      .notNull()
      .references(() => repairSystems.id),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    /** À faire vérifier sans attendre : badge « Urgent » sur la carte du symptôme (étape « panne »). */
    urgent: boolean("urgent").notNull().default(false),
    /** Créé ou modifié dans l'administration (S7) : l'import ne le modifie ni ne le désactive plus. */
    adminEditedAt: timestamp("admin_edited_at", { withTimezone: true }),
  },
  (table) => [index("symptoms_system_idx").on(table.systemId)],
);

/** Symptôme → pièces probables, de la plus à la moins probable (rank croissant). */
export const symptomItems = pgTable(
  "symptom_items",
  {
    symptomId: integer("symptom_id")
      .notNull()
      .references(() => symptoms.id),
    itemId: integer("item_id")
      .notNull()
      .references(() => repairItems.id),
    rank: smallint("rank").notNull(),
  },
  (table) => [primaryKey({ columns: [table.symptomId, table.itemId] })],
);

/**
 * Filtrage selon le véhicule : une pièce n'est proposée qu'aux énergies listées.
 * Aucune ligne = toutes les énergies (ex. vidange : essence, diesel, hybride, GPL — pas électrique).
 */
export const itemVehicleRules = pgTable(
  "item_vehicle_rules",
  {
    itemId: integer("item_id")
      .notNull()
      .references(() => repairItems.id),
    energy: vehicleEnergy("energy").notNull(),
  },
  (table) => [primaryKey({ columns: [table.itemId, table.energy] })],
);

/** Même règle pour les symptômes (ex. « autonomie réduite » : électrique et hybride seulement). */
export const symptomVehicleRules = pgTable(
  "symptom_vehicle_rules",
  {
    symptomId: integer("symptom_id")
      .notNull()
      .references(() => symptoms.id),
    energy: vehicleEnergy("energy").notNull(),
  },
  (table) => [primaryKey({ columns: [table.symptomId, table.energy] })],
);

/** Type d'entrée du catalogue, pour les traductions et les synonymes. */
export const catalogEntity = pgEnum("catalog_entity", ["system", "item", "symptom"]);

/** Libellés traduits : un par entrée et par langue (l'import exige toutes les langues). */
export const catalogTranslations = pgTable(
  "catalog_translations",
  {
    entityType: catalogEntity("entity_type").notNull(),
    entityId: integer("entity_id").notNull(),
    language: varchar("language", { length: 16 })
      .notNull()
      .references(() => languages.code),
    label: text("label").notNull(),
    /** Système seulement : exemples affichés sur la tuile du thème (« Voyant, fumée, puissance »). */
    examples: text("examples").array().notNull().default(sql`'{}'::text[]`),
  },
  (table) => [primaryKey({ columns: [table.entityType, table.entityId, table.language] })],
);

/** Synonymes par langue (« pipe d'admission » = « collecteur d'admission »), utilisés par la recherche (S6). */
export const catalogSynonyms = pgTable(
  "catalog_synonyms",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    entityType: catalogEntity("entity_type").notNull(),
    entityId: integer("entity_id").notNull(),
    language: varchar("language", { length: 16 })
      .notNull()
      .references(() => languages.code),
    term: text("term").notNull(),
  },
  (table) => [
    unique("catalog_synonyms_entry_term_unique").on(table.entityType, table.entityId, table.language, table.term),
    index("catalog_synonyms_language_idx").on(table.language),
  ],
);

/**
 * Index de recherche du catalogue (F2), reconstruit par `pnpm catalog:import` : une ligne par libellé et par synonyme,
 * dans sa langue. search_text est normalisé (lib/text/normalize.ts) ; recherche par similarité de trigrammes (pg_trgm).
 */
export const catalogSearchEntries = pgTable(
  "catalog_search_entries",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    entityType: catalogEntity("entity_type").notNull(),
    entityId: integer("entity_id").notNull(),
    language: varchar("language", { length: 16 })
      .notNull()
      .references(() => languages.code),
    /** Texte d'origine (libellé ou synonyme), affiché quand c'est un synonyme qui correspond. */
    term: text("term").notNull(),
    searchText: text("search_text").notNull(),
    isLabel: boolean("is_label").notNull(),
  },
  (table) => [
    index("catalog_search_entries_trgm_idx").using("gin", table.searchText.op("gin_trgm_ops")),
    index("catalog_search_entries_language_idx").on(table.language),
  ],
);

/**
 * Recherches du catalogue sans résultat (F2), pour enrichir le catalogue (administration, F9).
 * Texte, langue, véhicule, date — aucun lien vers la demande ni donnée de contact.
 */
export const searchMisses = pgTable(
  "search_misses",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    query: text("query").notNull(),
    normalizedQuery: text("normalized_query").notNull(),
    language: varchar("language", { length: 16 })
      .notNull()
      .references(() => languages.code),
    makeId: integer("make_id").references(() => vehicleMakes.id),
    modelId: integer("model_id").references(() => vehicleModels.id),
    generationId: integer("generation_id").references(() => vehicleGenerations.id),
    energy: vehicleEnergy("energy"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Traitée dans l'administration (ajoutée au catalogue ou ignorée) : n'apparaît plus dans la liste. */
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    index("search_misses_created_idx").on(table.createdAt),
    index("search_misses_open_idx").on(table.normalizedQuery).where(sql`${table.resolvedAt} is null`),
  ],
);
