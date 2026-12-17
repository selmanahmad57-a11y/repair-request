import { boolean, char, numeric, pgTable, text, varchar } from "drizzle-orm/pg-core";
import { languages } from "./languages";

/** Pays : monnaie, TVA, format de plaque, langue et fuseau par défaut. */
export const countries = pgTable("countries", {
  code: char("code", { length: 2 }).primaryKey(),
  currency: char("currency", { length: 3 }).notNull(),
  vatRatePercent: numeric("vat_rate_percent", { precision: 5, scale: 2, mode: "number" }).notNull(),
  platePattern: text("plate_pattern").notNull(),
  /** Exemple de plaque affiché à l'automobiliste (respecte plate_pattern, vérifié par les tests) ; null : aucun exemple. */
  plateExample: text("plate_example"),
  defaultLanguage: varchar("default_language", { length: 16 })
    .notNull()
    .references(() => languages.code),
  timezone: text("timezone").notNull(),
  active: boolean("active").notNull().default(false),
});
