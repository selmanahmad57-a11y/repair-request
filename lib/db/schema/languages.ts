import { boolean, integer, pgEnum, pgTable, varchar } from "drizzle-orm/pg-core";

export const textDirection = pgEnum("text_direction", ["ltr", "rtl"]);

/** Langues de l'interface. Ajouter une langue = une ligne ici + un fichier /messages/<code>.json. */
export const languages = pgTable("languages", {
  code: varchar("code", { length: 16 }).primaryKey(),
  direction: textDirection("direction").notNull(),
  active: boolean("active").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
});
