import {
  boolean,
  char,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { adminUsers } from "./admin";
import { repairItems } from "./catalog";
import { countries } from "./countries";
import { languages } from "./languages";
import { vehicleEnergy, vehicleMakes } from "./vehicles";

/**
 * Statut d'un garage (F8) : `validated` (contrôles automatiques passés), `pending_review` (à vérifier dans
 * l'administration, F9), `rejected` (refusé), `suspended` (suspendu).
 */
export const garageStatus = pgEnum("garage_status", ["validated", "pending_review", "rejected", "suspended"]);

/**
 * Motifs d'une vérification manuelle : établissement ou entreprise fermé, code d'activité hors liste, SIRET absent du
 * registre public (inconnu ou non diffusible), données partiellement masquées par le registre.
 */
export const garageReviewReason = pgEnum("garage_review_reason", [
  "establishment_inactive",
  "legal_unit_inactive",
  "activity_not_allowed",
  "not_in_registry",
  "partial_diffusion",
]);

/** F9 — motif d'un refus après vérification manuelle (liste fermée, traduite dans l'e-mail au garage). */
export const garageRejectionReason = pgEnum("garage_rejection_reason", [
  "company_inactive",
  "activity_not_eligible",
  "identity_not_proven",
  "proof_not_received",
  "other",
]);

/** Origine des coordonnées GPS : géocodage de l'adresse (France : Base Adresse Nationale) ou registre des entreprises. */
/** F8 — généraliste (toutes les demandes compatibles) ou spécialiste (seulement celles de ses domaines). */
export const garageKind = pgEnum("garage_kind", ["general", "specialist"]);

export const garageLocationSource = pgEnum("garage_location_source", ["geocoder", "registry"]);

/** Garage inscrit (F8). Une adresse e-mail par garage : elle sert à la connexion par lien. */
export const garages = pgTable(
  "garages",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    countryCode: char("country_code", { length: 2 })
      .notNull()
      .references(() => countries.code),
    /** Identifiant d'établissement du pays (France : SIRET). */
    registryId: varchar("registry_id", { length: 32 }).notNull(),
    /** Nom affiché (enseigne par défaut, modifiable à l'inscription). */
    name: text("name").notNull(),
    /** Dénomination au registre (vide si le SIRET n'y figure pas). */
    legalName: text("legal_name"),
    address: text("address").notNull(),
    postalCode: varchar("postal_code", { length: 16 }),
    city: text("city"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    locationSource: garageLocationSource("location_source"),
    /** Date du dernier géocodage tenté (null : jamais tenté). */
    geocodedAt: timestamp("geocoded_at", { withTimezone: true }),
    /** Adresse de la page publique (/garages/<slug>), fixée à l'inscription : les liens et QR codes restent valables. */
    slug: varchar("slug", { length: 80 }).notNull().unique(),
    /** Rayon d'intervention en km (null : valeur par défaut garage.radius_default_km). */
    radiusKm: smallint("radius_km"),
    /** F8 — généraliste ou spécialiste ; un spécialiste ne reçoit que les demandes de ses domaines (specialties). */
    /** Null : profil jamais enregistré (garage incomplet, non proposé, page publique masquée). */
    kind: garageKind("kind"),
    /** Domaines de spécialité (clés du paramètre garage.specialties) ; vide pour un généraliste. */
    specialties: text("specialties").array().notNull().default([]),
    /** Énergies acceptées ; null : profil jamais enregistré (garage incomplet). */
    acceptedEnergies: vehicleEnergy("accepted_energies").array(),
    /** Types de véhicules acceptés (paramètre vehicle.types) ; null : profil jamais enregistré (garage incomplet). */
    acceptedVehicleTypes: text("accepted_vehicle_types").array(),
    /** Certifications déclarées par le garage (paramètre garage.certifications), non vérifiées par la plateforme. */
    certifications: text("certifications").array().notNull().default([]),
    /** Codes d'activité publiés par le registre (NAF rév. 2 et NAF 2025 en France). */
    activityCodes: text("activity_codes").array().notNull().default([]),
    /** Vrai si nom et adresse viennent du registre (faux : saisis par le garage, à vérifier). */
    fromRegistry: boolean("from_registry").notNull(),
    /** Date du contrôle auprès du registre. */
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    status: garageStatus("status").notNull(),
    reviewReasons: garageReviewReason("review_reasons").array().notNull().default([]),
    /** F9 — vérification manuelle : justificatif demandé, décision (date, administrateur, motif d'un refus). */
    proofRequestedAt: timestamp("proof_requested_at", { withTimezone: true }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: integer("reviewed_by").references(() => adminUsers.id, { onDelete: "set null" }),
    rejectionReason: garageRejectionReason("rejection_reason"),
    /** Adresse e-mail de connexion, en minuscules. */
    email: varchar("email", { length: 254 }).notNull().unique(),
    language: varchar("language", { length: 16 })
      .notNull()
      .references(() => languages.code),
    /** Version des conditions acceptées (paramètre garage.terms_version) et date d'acceptation. */
    termsVersion: varchar("terms_version", { length: 32 }).notNull(),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  },
  (table) => [
    unique("garages_country_registry_unique").on(table.countryCode, table.registryId),
    index("garages_status_idx").on(table.status),
  ],
);

/** Liens de connexion envoyés par e-mail : empreinte du jeton seule, usage unique, durée en paramètre. */
export const garageLoginTokens = pgTable(
  "garage_login_tokens",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    garageId: integer("garage_id")
      .notNull()
      .references(() => garages.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (table) => [index("garage_login_tokens_expires_idx").on(table.expiresAt)],
);

/** Sessions des garages : empreinte du jeton du cookie, expiration (paramètre garage.session_days). */
export const garageSessions = pgTable(
  "garage_sessions",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    garageId: integer("garage_id")
      .notNull()
      .references(() => garages.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("garage_sessions_expires_idx").on(table.expiresAt)],
);

/**
 * Cache des réponses du registre des entreprises (limite de l'API : 7 requêtes/s par IP). Seuls les champs utiles sont
 * gardés (lib/company-registry/types.ts) ; `record` est nul quand le SIRET est introuvable. Durée : garage.registry_cache_hours.
 */
export const companyLookups = pgTable(
  "company_lookups",
  {
    countryCode: char("country_code", { length: 2 })
      .notNull()
      .references(() => countries.code),
    registryId: varchar("registry_id", { length: 32 }).notNull(),
    record: jsonb("record"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.countryCode, table.registryId] })],
);

/**
 * Horaires d'ouverture (F8) : jusqu'à deux plages par jour (matin et après-midi, pour la pause de midi). Jour ISO
 * (1 = lundi … 7 = dimanche), plage 0 ou 1. Aucun enregistrement pour un jour : fermé.
 */
export const garageHours = pgTable(
  "garage_hours",
  {
    garageId: integer("garage_id")
      .notNull()
      .references(() => garages.id, { onDelete: "cascade" }),
    weekday: smallint("weekday").notNull(),
    slot: smallint("slot").notNull(),
    opensAt: time("opens_at").notNull(),
    closesAt: time("closes_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.garageId, table.weekday, table.slot] })],
);

/** Prestations proposées (F8) : pièces / prestations du catalogue (F2) cochées par le garage. */
export const garageServices = pgTable(
  "garage_services",
  {
    garageId: integer("garage_id")
      .notNull()
      .references(() => garages.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => repairItems.id),
  },
  (table) => [primaryKey({ columns: [table.garageId, table.itemId] }), index("garage_services_item_idx").on(table.itemId)],
);

/** Marques de spécialité (F8, facultatives) : servent à trier les garages proposés (F4), sans exclure les autres. */
export const garageBrands = pgTable(
  "garage_brands",
  {
    garageId: integer("garage_id")
      .notNull()
      .references(() => garages.id, { onDelete: "cascade" }),
    makeId: integer("make_id")
      .notNull()
      .references(() => vehicleMakes.id),
  },
  (table) => [primaryKey({ columns: [table.garageId, table.makeId] })],
);

/** Langues parlées dans le garage (F8), codes ISO 639-1 de la liste garage.spoken_languages. */
export const garageLanguages = pgTable(
  "garage_languages",
  {
    garageId: integer("garage_id")
      .notNull()
      .references(() => garages.id, { onDelete: "cascade" }),
    language: varchar("language", { length: 16 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.garageId, table.language] })],
);

/**
 * Cache du géocodage des adresses (France : Base Adresse Nationale, Licence Ouverte 2.0 : stockage autorisé, source
 * citée). Clé : adresse normalisée. `result` est nul quand l'adresse n'a pas été trouvée. Durée : geocoder.cache_days.
 */
export const geocodeLookups = pgTable(
  "geocode_lookups",
  {
    countryCode: char("country_code", { length: 2 })
      .notNull()
      .references(() => countries.code),
    queryKey: text("query_key").notNull(),
    result: jsonb("result"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.countryCode, table.queryKey] })],
);

/**
 * F9 — justificatif envoyé par un garage à vérifier (Kbis ou avis de situation INSEE : PDF, JPEG ou PNG), conservé
 * dans le stockage objet (préfixe garages/<id>/) ; consultable seulement par un administrateur connecté.
 */
export const garageDocuments = pgTable(
  "garage_documents",
  {
    id: uuid("id").primaryKey(),
    /**
     * Null : garage supprimé. La ligne reste pour que la purge (lib/retention/garage-proofs.ts) supprime aussi le
     * fichier stocké, même si le garage a été supprimé directement en base.
     */
    garageId: integer("garage_id").references(() => garages.id, { onDelete: "set null" }),
    storageKey: varchar("storage_key", { length: 160 }).notNull().unique(),
    contentType: varchar("content_type", { length: 64 }).notNull(),
    byteSize: integer("byte_size").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("garage_documents_garage_idx").on(table.garageId)],
);
