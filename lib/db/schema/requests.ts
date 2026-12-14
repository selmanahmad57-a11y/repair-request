import { char, index, integer, jsonb, numeric, pgEnum, pgTable, smallint, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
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
  /** Type de véhicule (paramètre vehicle.types) ; null pour les demandes créées avant ce choix. */
  vehicleType: varchar("vehicle_type", { length: 32 }),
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

/** Résultat d'une analyse IA de description libre (F3) : analysée, « à préciser » (confiance faible) ou mode dégradé. */
export const aiAnalysisStatus = pgEnum("ai_analysis_status", ["analyzed", "to_clarify", "degraded"]);

/**
 * Analyse IA d'une description libre (F3, §8). La description est conservée NETTOYÉE (e-mails, téléphones et plaques
 * masqués) : c'est le texte envoyé à l'IA et transmis au garage. Chaque analyse garde fournisseur, modèle, version du
 * prompt, consommation, coût et durée. Les propositions confirmées par l'automobiliste sont enregistrées à part.
 */
export const requestAiAnalyses = pgTable(
  "request_ai_analyses",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    status: aiAnalysisStatus("status").notNull(),
    /** Texte saisi, nettoyé des données personnelles ; vide si l'automobiliste n'a envoyé qu'un message vocal ou des photos. */
    description: text("description").notNull(),
    /** Transcription du message vocal, nettoyée des données personnelles ; null sans message vocal. */
    transcript: text("transcript"),
    /** Échec de la transcription du message vocal (le message reste transmis au garage). */
    transcriptFailure: varchar("transcript_failure", { length: 32 }),
    detectedLanguage: varchar("detected_language", { length: 16 }),
    garageLanguage: varchar("garage_language", { length: 16 }).notNull(),
    garageTranslation: text("garage_translation"),
    /** [{ key: "symptom:…" | "item:…", confidence }] */
    proposals: jsonb("proposals").notNull(),
    /** { symptoms, context, probableParts, urgency }, dans la langue du garage. */
    garageSheet: jsonb("garage_sheet"),
    /** { probableCause, priceMin, priceMax }, dans la langue de l'automobiliste ; estimation indicative seulement. */
    customerEstimate: jsonb("customer_estimate"),
    currency: char("currency", { length: 3 }).notNull(),
    failureReason: varchar("failure_reason", { length: 32 }),
    provider: varchar("provider", { length: 32 }).notNull(),
    model: varchar("model", { length: 64 }).notNull(),
    promptName: varchar("prompt_name", { length: 64 }),
    promptVersion: smallint("prompt_version"),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cost: numeric("cost", { precision: 12, scale: 6 }).notNull(),
    costCurrency: char("cost_currency", { length: 3 }).notNull(),
    durationMs: integer("duration_ms").notNull(),
    /** Clés retenues par l'automobiliste (« valide ou corrige la proposition »), null tant qu'il n'a pas validé. */
    confirmedKeys: jsonb("confirmed_keys"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("request_ai_analyses_request_idx").on(table.requestId, table.createdAt)],
);

export const mediaKind = pgEnum("media_kind", ["photo", "audio"]);

/**
 * F3 — photos et messages vocaux d'une demande : références au stockage objet (clé sans donnée personnelle).
 * Photos réencodées sans métadonnées (EXIF, GPS) avant stockage. Supprimées avec la demande (les objets du stockage
 * sont purgés par préfixe requests/<id>/).
 */
export const requestMedia = pgTable(
  "request_media",
  {
    id: uuid("id").primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    analysisId: integer("analysis_id").references(() => requestAiAnalyses.id, { onDelete: "set null" }),
    kind: mediaKind("kind").notNull(),
    /** Ordre d'envoi dans l'analyse (0, 1, 2…). */
    position: smallint("position").notNull(),
    storageKey: varchar("storage_key", { length: 160 }).notNull().unique(),
    contentType: varchar("content_type", { length: 64 }).notNull(),
    byteSize: integer("byte_size").notNull(),
    width: integer("width"),
    height: integer("height"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("request_media_request_idx").on(table.requestId, table.createdAt)],
);
