import { bigint, boolean, index, integer, pgTable, timestamp, varchar, text } from "drizzle-orm/pg-core";

/**
 * Comptes administrateurs (F9). Créés uniquement par `pnpm admin:create` (aucune inscription en ligne).
 * E-mail enregistré en minuscules ; mot de passe haché (scrypt, sel aléatoire), jamais stocké en clair.
 * Seconde authentification obligatoire (TOTP, §9) : secret chiffré avec le trousseau de la plaque (AES-256-GCM),
 * créé à la première connexion et actif une fois le premier code validé ; dernier pas de temps utilisé (anti-rejeu).
 */
export const adminUsers = pgTable("admin_users", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  email: varchar("email", { length: 254 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  totpSecret: text("totp_secret"),
  totpEnabledAt: timestamp("totp_enabled_at", { withTimezone: true }),
  totpLastStep: bigint("totp_last_step", { mode: "number" }),
});

/**
 * Sessions d'administration. Le cookie porte un jeton aléatoire ; seule son empreinte SHA-256 est en base.
 * Durée : paramètre admin.session_hours. Les sessions expirées sont purgées à chaque connexion.
 * Après le mot de passe seul, la session est « en attente » (`verified_at` vide, durée admin.totp_challenge_minutes) :
 * elle ne donne accès qu'à la saisie du code TOTP, qui la remplace par une session complète (nouveau jeton).
 */
export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    adminUserId: integer("admin_user_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
  },
  (table) => [index("admin_sessions_expires_idx").on(table.expiresAt)],
);
