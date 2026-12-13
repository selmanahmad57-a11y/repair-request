import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

/** Motorisation simplifiée (F1) : énergie obligatoire, cylindrée et puissance facultatives. */
export const vehicleEnergy = pgEnum("vehicle_energy", ["petrol", "diesel", "hybrid", "electric", "lpg"]);

/** Origine d'une ligne du référentiel véhicules. */
export const vehicleDataSource = pgEnum("vehicle_data_source", ["wikidata", "ademe", "manual"]);

/**
 * Sources de données externes et leur mention obligatoire (licence, date de mise à jour).
 * Ex. ADEME Car Labelling : Licence Ouverte v2.0, mention de la source et de la date exigée.
 */
export const dataSources = pgTable("data_sources", {
  key: varchar("key", { length: 32 }).primaryKey(),
  name: text("name").notNull(),
  license: text("license").notNull(),
  licenseUrl: text("license_url").notNull(),
  url: text("url").notNull(),
  sourceUpdatedAt: timestamp("source_updated_at", { withTimezone: true }),
  retrievedAt: timestamp("retrieved_at", { withTimezone: true }).notNull(),
});

export const vehicleMakes = pgTable("vehicle_makes", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  /** Clé stable (ex. "renault"), utilisée par l'import. */
  key: varchar("key", { length: 64 }).notNull().unique(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const vehicleModels = pgTable(
  "vehicle_models",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    makeId: integer("make_id")
      .notNull()
      .references(() => vehicleMakes.id),
    /** Identifiant dans la source (ex. "wd:Q309258", "ademe:RENAULT/KANGOO"). */
    externalId: varchar("external_id", { length: 128 }).notNull().unique(),
    source: vehicleDataSource("source").notNull(),
    name: text("name").notNull(),
    yearStart: smallint("year_start"),
    yearEnd: smallint("year_end"),
    active: boolean("active").notNull().default(true),
  },
  (table) => [index("vehicle_models_make_idx").on(table.makeId)],
);

export const vehicleGenerations = pgTable(
  "vehicle_generations",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    modelId: integer("model_id")
      .notNull()
      .references(() => vehicleModels.id),
    externalId: varchar("external_id", { length: 128 }).notNull().unique(),
    source: vehicleDataSource("source").notNull(),
    name: text("name").notNull(),
    yearStart: smallint("year_start"),
    yearEnd: smallint("year_end"),
    /** Ordre chronologique dans le modèle (Clio I, II, III…). */
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
  },
  (table) => [index("vehicle_generations_model_idx").on(table.modelId)],
);

/** Versions précises connues (ADEME) : facultatives, pré-remplissent cylindrée et puissance. */
export const vehicleVariants = pgTable(
  "vehicle_variants",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    modelId: integer("model_id")
      .notNull()
      .references(() => vehicleModels.id),
    generationId: integer("generation_id").references(() => vehicleGenerations.id),
    externalId: varchar("external_id", { length: 128 }).notNull().unique(),
    source: vehicleDataSource("source").notNull(),
    label: text("label").notNull(),
    energy: vehicleEnergy("energy").notNull(),
    displacementCc: integer("displacement_cc"),
    powerKw: integer("power_kw"),
    active: boolean("active").notNull().default(true),
  },
  (table) => [index("vehicle_variants_model_idx").on(table.modelId, table.generationId)],
);

/**
 * Index de recherche des véhicules (F1), reconstruit par `pnpm vehicles:import`.
 * Une entrée par modèle et par génération ; search_text normalisé (minuscules, sans accents,
 * chiffres romains convertis : « Renault Clio IV » → « renault clio 4 »).
 */
export const vehicleSearchEntries = pgTable(
  "vehicle_search_entries",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    makeId: integer("make_id")
      .notNull()
      .references(() => vehicleMakes.id),
    modelId: integer("model_id")
      .notNull()
      .references(() => vehicleModels.id),
    generationId: integer("generation_id").references(() => vehicleGenerations.id),
    searchText: text("search_text").notNull(),
  },
  (table) => [index("vehicle_search_entries_trgm_idx").using("gin", table.searchText.op("gin_trgm_ops"))],
);

/** Mots désignant une énergie dans la recherche (« diesel », « gazole », « dCi », « ديزل »…), normalisés. */
export const vehicleEnergyTerms = pgTable("vehicle_energy_terms", {
  term: varchar("term", { length: 64 }).primaryKey(),
  energy: vehicleEnergy("energy").notNull(),
});
