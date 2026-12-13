import { char, integer, pgEnum, pgTable, smallint, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { countries } from "./countries";
import { languages } from "./languages";
import { vehicleEnergy, vehicleGenerations, vehicleMakes, vehicleModels, vehicleVariants } from "./vehicles";

/** Statuts d'une demande (F4). */
export const requestStatus = pgEnum("request_status", [
  "draft",
  "sent",
  "answered",
  "accepted",
  "appointment_confirmed",
  "cancelled",
  "expired",
]);

/**
 * Demande de devis. Créée en brouillon à la fin de l'identification du véhicule (F1),
 * complétée par les étapes suivantes (F2–F4).
 * L'identifiant est un UUID aléatoire : il sert de lien de suivi non devinable.
 */
export const requests = pgTable("requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  status: requestStatus("status").notNull().default("draft"),
  language: varchar("language", { length: 16 })
    .notNull()
    .references(() => languages.code),
  countryCode: char("country_code", { length: 2 })
    .notNull()
    .references(() => countries.code),
  makeId: integer("make_id")
    .notNull()
    .references(() => vehicleMakes.id),
  modelId: integer("model_id")
    .notNull()
    .references(() => vehicleModels.id),
  generationId: integer("generation_id").references(() => vehicleGenerations.id),
  variantId: integer("variant_id").references(() => vehicleVariants.id),
  energy: vehicleEnergy("energy").notNull(),
  displacementCc: integer("displacement_cc"),
  powerHp: smallint("power_hp"),
  /** Plaque d'immatriculation chiffrée (AES-256-GCM, voir lib/crypto/plate.ts). Jamais en clair. */
  plateEncrypted: text("plate_encrypted"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
