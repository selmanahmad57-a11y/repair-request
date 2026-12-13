import { char, integer, jsonb, pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";
import { countries } from "./countries";

/**
 * Paramètres métier. country_code NULL = valeur globale ; une ligne par pays la surcharge.
 * Les clés et leurs schémas de validation sont déclarés dans /lib/config/settings.ts.
 */
export const settings = pgTable(
  "settings",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    key: text("key").notNull(),
    countryCode: char("country_code", { length: 2 }).references(() => countries.code),
    value: jsonb("value").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique("settings_key_country_unique").on(table.key, table.countryCode).nullsNotDistinct()],
);
