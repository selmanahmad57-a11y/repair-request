import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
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
  /** Jeton chiffré (lib/plate : sealAccessToken), pour remettre le lien de suivi dans les notifications. */
  accessTokenEncrypted: text("access_token_encrypted"),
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
  /**
   * F4 — position du client (ville géocodée ou géolocalisation acceptée), arrondie (paramètre
   * request.location_decimals) : jamais la position exacte.
   */
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  /** Ville reconnue (ou null pour une géolocalisation), affichée au garage. */
  locationLabel: varchar("location_label", { length: 160 }),
  /** Disponibilités souhaitées (texte libre facultatif, nettoyé des données personnelles). */
  availability: text("availability"),
  /** Version des conditions acceptées par l'automobiliste à l'envoi (paramètre customer.terms_version). */
  termsVersion: varchar("terms_version", { length: 32 }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  /** Expiration sans réponse (sent_at + request.expiry_hours). */
  expiresAt: timestamp("expires_at", { withTimezone: true }),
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
 * Photos réencodées sans métadonnées (EXIF, GPS) avant stockage. Supprimés (fichier puis ligne) quand la demande
 * expire ou est supprimée (lib/retention/purge.ts). Une demande supprimée directement en base laisse ses lignes sans
 * demande (request_id nul) : la purge suivante supprime alors leurs fichiers.
 */
export const requestMedia = pgTable(
  "request_media",
  {
    id: uuid("id").primaryKey(),
    requestId: uuid("request_id").references(() => requests.id, { onDelete: "set null" }),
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

/** F4 — pannes choisies dans le catalogue (« item:<clé> » ou « symptom:<clé> »), dans l'ordre du choix. */
export const requestItems = pgTable(
  "request_items",
  {
    requestId: uuid("request_id")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    key: varchar("key", { length: 96 }).notNull(),
    position: smallint("position").notNull(),
  },
  (table) => [primaryKey({ columns: [table.requestId, table.key] })],
);

/**
 * F4 — contact de l'automobiliste pour une demande (minimum de données, pas de compte) : prénom ou nom, e-mail et/ou
 * téléphone (E.164), accord WhatsApp explicite, langue. Visible seulement des garages destinataires. Jamais journalisé.
 */
export const customers = pgTable("customers", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  requestId: uuid("request_id")
    .notNull()
    .unique()
    .references(() => requests.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 120 }).notNull(),
  email: varchar("email", { length: 254 }),
  phone: varchar("phone", { length: 20 }),
  whatsappOptIn: boolean("whatsapp_opt_in").notNull().default(false),
  language: varchar("language", { length: 16 })
    .notNull()
    .references(() => languages.code),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Statut d'une demande pour un garage destinataire (F4, F5). */
export const recipientStatus = pgEnum("recipient_status", ["selected", "sent", "answered", "declined", "expired"]);

/** F5 — motif d'un refus (liste fermée, traduite à l'affichage : jamais de texte libre non traduit). */
export const declineReason = pgEnum("decline_reason", ["no_capacity", "outside_expertise", "parts_unavailable", "too_far", "other"]);

/**
 * F4 — garages choisis (statut « selected » avant l'envoi), puis destinataires. `covered` : indices des pannes de la
 * demande que le garage couvre, sur `total` (« couvre 1 sur 2 »).
 */
export const requestRecipients = pgTable(
  "request_recipients",
  {
    requestId: uuid("request_id")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    garageId: integer("garage_id")
      .notNull()
      .references(() => garages.id, { onDelete: "cascade" }),
    status: recipientStatus("status").notNull().default("selected"),
    covered: smallint("covered").array().notNull().default([]),
    total: smallint("total").notNull(),
    /** Distance arrondie au km lors du choix, si la position est connue. */
    distanceKm: smallint("distance_km"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** F5 — date de la réponse (devis ou refus) et motif du refus. */
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    declineReason: declineReason("decline_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.requestId, table.garageId] }),
    index("request_recipients_garage_idx").on(table.garageId, table.status),
  ],
);

/** F5 — disponibilité des pièces annoncée dans un devis. */
export const partsAvailability = pgEnum("parts_availability", ["available", "to_order", "unavailable"]);

/**
 * F5 — devis d'un garage destinataire (un seul par garage et par demande). Montants en unités mineures de la monnaie
 * du pays (centimes), TTC ; taux de TVA du pays retenu au moment du devis. Le commentaire est traduit (IA) dans la
 * langue du client ; chaque traduction garde fournisseur, modèle, prompt, coût et durée.
 */
export const quotes = pgTable(
  "quotes",
  {
    id: uuid("id").primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    garageId: integer("garage_id")
      .notNull()
      .references(() => garages.id, { onDelete: "cascade" }),
    priceMinor: integer("price_minor").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    vatRatePercent: numeric("vat_rate_percent", { precision: 5, scale: 2, mode: "number" }).notNull(),
    partsMinor: integer("parts_minor"),
    laborMinor: integer("labor_minor"),
    partsAvailability: partsAvailability("parts_availability").notNull(),
    partsDelayDays: smallint("parts_delay_days"),
    comment: text("comment"),
    commentLanguage: varchar("comment_language", { length: 16 }),
    commentTranslation: text("comment_translation"),
    translationLanguage: varchar("translation_language", { length: 16 }),
    translationFailure: varchar("translation_failure", { length: 32 }),
    translationProvider: varchar("translation_provider", { length: 32 }),
    translationModel: varchar("translation_model", { length: 64 }),
    translationPromptVersion: smallint("translation_prompt_version"),
    translationCost: numeric("translation_cost", { precision: 12, scale: 6 }),
    translationCostCurrency: char("translation_cost_currency", { length: 3 }),
    translationDurationMs: integer("translation_duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("quotes_request_garage_idx").on(table.requestId, table.garageId)],
);

/** F5 — créneaux proposés (1 à quote.max_slots), en UTC ; affichés dans le fuseau du pays. */
export const quoteSlots = pgTable(
  "quote_slots",
  {
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.quoteId, table.position] })],
);

export const appointmentStatus = pgEnum("appointment_status", ["confirmed", "cancelled"]);
export const appointmentParty = pgEnum("appointment_party", ["customer", "garage"]);
/** F6 — motif d'une annulation (liste fermée, traduite à l'affichage et dans les notifications). */
export const cancelReason = pgEnum("cancel_reason", ["unavailable", "found_elsewhere", "no_longer_needed", "parts_issue", "other"]);

/**
 * F6 — rendez-vous : devis et créneau choisis par l'automobiliste. Un seul rendez-vous confirmé par demande (index
 * partiel) ; un rendez-vous annulé par le garage laisse le client choisir un autre devis. Les annulations sont
 * comptées par garage (indicateur de fiabilité, non public en V1).
 */
export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    garageId: integer("garage_id")
      .notNull()
      .references(() => garages.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    status: appointmentStatus("status").notNull().default("confirmed"),
    cancelledBy: appointmentParty("cancelled_by"),
    cancelReason: cancelReason("cancel_reason"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("appointments_confirmed_request_idx").on(table.requestId).where(sql`status = 'confirmed'`),
    index("appointments_garage_idx").on(table.garageId, table.status),
    index("appointments_reminder_idx").on(table.startsAt).where(sql`status = 'confirmed' and reminder_sent_at is null`),
  ],
);

export const notificationStatus = pgEnum("notification_status", ["sent", "failed", "skipped"]);

/**
 * F7 — historique des envois : type, canal, destinataire (garage ou demande), résultat. Jamais l'adresse, le numéro
 * ni le texte du message (aucune donnée personnelle en clair).
 */
export const notificationsLog = pgTable(
  "notifications_log",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    type: varchar("type", { length: 64 }).notNull(),
    channel: varchar("channel", { length: 16 }),
    status: notificationStatus("status").notNull(),
    requestId: uuid("request_id").references(() => requests.id, { onDelete: "cascade" }),
    garageId: integer("garage_id").references(() => garages.id, { onDelete: "cascade" }),
    providerMessageId: varchar("provider_message_id", { length: 128 }),
    errorCode: varchar("error_code", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("notifications_log_request_idx").on(table.requestId, table.createdAt)],
);
