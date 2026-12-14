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
  text,
  timestamp,
  unique,
  varchar,
} from "drizzle-orm/pg-core";
import { countries } from "./countries";
import { languages } from "./languages";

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
    /** Codes d'activité publiés par le registre (NAF rév. 2 et NAF 2025 en France). */
    activityCodes: text("activity_codes").array().notNull().default([]),
    /** Vrai si nom et adresse viennent du registre (faux : saisis par le garage, à vérifier). */
    fromRegistry: boolean("from_registry").notNull(),
    /** Date du contrôle auprès du registre. */
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    status: garageStatus("status").notNull(),
    reviewReasons: garageReviewReason("review_reasons").array().notNull().default([]),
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
