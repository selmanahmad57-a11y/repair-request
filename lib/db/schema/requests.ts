import { char, index, integer, pgEnum, pgTable, smallint, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { countries } from "./countries";
import { garages } from "./garages";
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
 * L'identifiant (UUID) est interne. Le lien de suivi utilise un jeton de 256 bits dont seule l'empreinte
 * SHA-256 est stockée (lib/requests/token.ts).
 */
export const requests = pgTable("requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  accessTokenHash: char("access_token_hash", { length: 64 }).notNull().unique(),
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
  /** Garage choisi depuis sa page publique (« Demander un devis »), ou null. */
  preferredGarageId: integer("preferred_garage_id").references(() => garages.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Limite de création (anti-abus) : un enregistrement par action réussie, par sujet.
 * Le sujet est un HMAC de l'adresse IP (RATE_LIMIT_IP_SECRET) : l'IP n'est jamais stockée en clair.
 * Les enregistrements plus vieux que la fenêtre sont supprimés à chaque passage.
 */
export const rateLimitHits = pgTable(
  "rate_limit_hits",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    action: varchar("action", { length: 64 }).notNull(),
    subjectHash: char("subject_hash", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("rate_limit_hits_lookup_idx").on(table.action, table.subjectHash, table.createdAt)],
);
