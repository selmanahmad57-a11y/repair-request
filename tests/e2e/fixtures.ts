import { createHash, createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { encryptPlate } from "../../lib/plate/crypto";
import type { garageRun } from "./garage-support";
import { sha256, sql, type trackRequests } from "./support";

/**
 * Fixtures e2e : garages, sessions, demandes et devis préparés directement en base, dans l'état exact que laissent les
 * parcours à l'écran (mêmes colonnes que lib/garages/repository.ts, lib/requests/journey-repository.ts,
 * lib/quotes/repository.ts). Les parcours eux-mêmes (inscription, profil, demande, devis) restent testés à l'écran dans
 * les fichiers qui les vérifient ; les autres tests partent de ces fixtures, bien plus rapides.
 */

type Run = ReturnType<typeof garageRun>;
type Requests = ReturnType<typeof trackRequests>;

/** Position du géocodage factice (tests/e2e/mocks/external-services.mjs) : Angers. */
const ANGERS = { latitude: 47.4739, longitude: -0.5545 };

const setting = async (key: string): Promise<unknown> =>
  (await sql().query("select value from settings where key = $1 and (country_code is null or country_code = 'FR') order by country_code nulls last limit 1", [key]))[0]
    ?.value;

export type GarageProfile = "none" | "general";

export interface SeedGarageOptions {
  /** « general » : profil complet comme fillProfile (garage-support.ts) ; « none » : profil jamais enregistré. */
  profile?: GarageProfile;
  status?: "validated" | "pending_review";
  reviewReasons?: string[];
  language?: string;
}

export interface SeededGarage {
  id: number;
  slug: string;
  name: string;
  email: string;
  siret: string;
  /** Première prestation (par clé) ; vide sans profil. */
  item: string;
  /** Libellés français des prestations, dans l'ordre du formulaire. */
  services: string[];
}

/**
 * Garage « GARAGE DES ESSAIS » à Angers (données du registre factice, adresse géocodée), au profil complet par défaut :
 * généraliste, diesel et électrique, voitures, lundi 8:00–12:00 et 14:00–18:30, samedi 9:00–12:00, deux prestations du
 * premier système, anglais et arabe, 25 km.
 */
export async function seedGarage(run: Run, options: SeedGarageOptions = {}): Promise<SeededGarage> {
  const db = sql();
  const profile = options.profile ?? "general";
  const status = options.status ?? "validated";
  const siret = run.newSiret(status === "validated" ? "active" : "closed");
  const email = run.newEmail();
  const slug = `garage-des-essais-angers-${randomBytes(4).toString("hex")}`;
  const general = profile === "general";
  const [row] = await db.query(
    `insert into garages (country_code, registry_id, name, legal_name, address, postal_code, city, latitude, longitude,
        location_source, geocoded_at, slug, radius_km, kind, accepted_energies, accepted_vehicle_types, activity_codes,
        from_registry, verified_at, status, review_reasons, email, language, terms_version, terms_accepted_at)
     values ('FR', $1, 'GARAGE DES ESSAIS', 'SOCIETE DES ESSAIS', '12 RUE DES ESSAIS 49000 ANGERS', '49000', 'ANGERS', $2, $3,
        'geocoder', now(), $4, $5, $6, $7::vehicle_energy[], $8::text[], array['45.20A', '95.31G'], true, now(), $9,
        $10::garage_review_reason[], $11, $12, $13, now())
     returning id`,
    [
      siret,
      ANGERS.latitude,
      ANGERS.longitude,
      slug,
      general ? 25 : null, // hardcode-ok: rayon du profil type des tests (km)
      general ? "general" : null,
      general ? ["diesel", "electric"] : null,
      general ? ["car"] : null,
      status,
      options.reviewReasons ?? (status === "pending_review" ? ["establishment_inactive"] : []),
      email,
      options.language ?? "fr",
      String(await setting("garage.terms_version")),
    ],
  );
  const id = row!.id as number;
  if (!general) return { id, slug, name: "GARAGE DES ESSAIS", email, siret, item: "", services: [] };

  const items = await db.query(
    `select i.id, i.key, t.label from repair_items i
       join repair_systems s on s.id = i.system_id
       join catalog_translations t on t.entity_type = 'item' and t.entity_id = i.id and t.language = 'fr'
      where i.active and s.id = (select id from repair_systems where active order by sort_order, id limit 1)
      order by i.sort_order, t.label limit 2`,
  );
  await db.transaction((tx) => [
    tx.query(
      `insert into garage_hours (garage_id, weekday, slot, opens_at, closes_at)
       values ($1, 1, 0, '08:00', '12:00'), ($1, 1, 1, '14:00', '18:30'), ($1, 6, 0, '09:00', '12:00')`,
      [id],
    ),
    tx.query("insert into garage_services (garage_id, item_id) select $1, unnest($2::int[])", [id, items.map((item) => item.id)]),
    tx.query("insert into garage_languages (garage_id, language) values ($1, 'en'), ($1, 'ar')", [id]),
  ]);
  const keys = items.map((item) => item.key as string).sort();
  return { id, slug, name: "GARAGE DES ESSAIS", email, siret, item: keys[0]!, services: items.map((item) => item.label as string) };
}

const sessionToken = () => randomBytes(32).toString("base64url");

/** Session du garage dans le navigateur de la page (cookie de lib/garages/auth.ts), sans lien de connexion. */
export async function signInGarage(page: Page, garageId: number): Promise<void> {
  const token = sessionToken();
  await sql().query("insert into garage_sessions (token_hash, garage_id, expires_at) values ($1, $2, now() + interval '1 day')", [
    sha256(token),
    garageId,
  ]);
  await page.context().addCookies([{ name: "garage_session", value: token, url: baseUrl(page), httpOnly: true, sameSite: "Lax" }]);
}

/** Compte administrateur jetable et sa session (cookie de lib/admin/session.ts). */
export async function adminFixture(): Promise<{ id: number; email: string; signIn(page: Page): Promise<void>; cleanup(): Promise<void> }> {
  const email = `admin-${randomBytes(6).toString("hex")}@example.test`;
  // Mot de passe inutilisable : la session est ouverte directement (la connexion est testée dans admin.spec.ts).
  const [row] = await sql().query("insert into admin_users (email, password_hash) values ($1, 'fixture:no-login') returning id", [email]);
  const id = row!.id as number;
  return {
    id,
    email,
    async signIn(page: Page) {
      const token = sessionToken();
      // Session complète (seconde authentification passée : la connexion et le TOTP sont testés dans admin*.spec.ts).
      await sql().query("insert into admin_sessions (token_hash, admin_user_id, expires_at, verified_at) values ($1, $2, now() + interval '1 hour', now())", [
        createHash("sha256").update(token, "utf8").digest("hex"),
        id,
      ]);
      await page.context().addCookies([{ name: "admin_session", value: token, url: baseUrl(page), httpOnly: true, sameSite: "Strict" }]);
    },
    async cleanup() {
      await sql().query("delete from admin_users where id = $1", [id]);
    },
  };
}

function baseUrl(page: Page): string {
  const configured = process.env.PLAYWRIGHT_BASE_URL ?? process.env.APP_BASE_URL;
  if (configured) return configured;
  return new URL(page.url()).origin;
}

/** Jeton chiffré avec la clé active (même trousseau que lib/plate), pour les liens de suivi des notifications. */
function sealToken(token: string): string {
  const id = process.env.PLATE_ENCRYPTION_KEY_ID;
  const key = process.env.PLATE_ENCRYPTION_KEY;
  if (!id || !key) throw new Error("PLATE_ENCRYPTION_KEY(_ID) manquantes pour les tests e2e");
  const active = { id, key: Buffer.from(key, "base64") };
  return encryptPlate(token, { active, keys: new Map([[id, active.key]]) });
}

/** Plaque chiffrée comme lib/plate (sealPlate). */
export function sealPlateForTest(plate: string): string {
  return sealToken(plate);
}

/** Secret TOTP chiffré comme lib/plate (sealSecret), pour un administrateur déjà enrôlé. */
export function sealTotpSecret(secret: Buffer): string {
  return sealToken(secret.toString("base64"));
}

export interface SeededRequest {
  requestId: string;
  token: string;
  email: string;
}

/**
 * Brouillon Renault Clio IV diesel à Angers, prestation choisie, garage sélectionné : toutes les étapes du parcours
 * sont ouvertes (prochaine étape : coordonnées).
 */
export async function seedDraftRequest(garage: Pick<SeededGarage, "id" | "item">, requests: Requests, locale = "fr"): Promise<SeededRequest> {
  const seeded = await seedSentRequest(garage, requests, locale);
  const db = sql();
  await db.transaction((tx) => [
    tx.query("update requests set status = 'draft', sent_at = null, expires_at = null where id = $1", [seeded.requestId]),
    tx.query("delete from customers where request_id = $1", [seeded.requestId]),
    tx.query("update request_recipients set status = 'selected', sent_at = null where request_id = $1", [seeded.requestId]),
  ]);
  return seeded;
}

/**
 * Demande Renault Clio IV diesel (voiture) envoyée à ce garage par « Ana », client de langue `locale`, pour la première
 * prestation du garage, à Angers : état laissé par markRequestSent (statut « sent », destinataire « sent »).
 */
export async function seedSentRequest(
  garage: Pick<SeededGarage, "id" | "item">,
  requests: Requests,
  locale = "fr",
  contact: { phone?: string; availability?: string } = {},
): Promise<SeededRequest> {
  const db = sql();
  const token = sessionToken();
  requests.track(token);
  const [vehicle] = await db.query(
    `select mo.make_id, mo.id as model_id, g.id as generation_id from vehicle_models mo
       join vehicle_makes m on m.id = mo.make_id join vehicle_generations g on g.model_id = mo.id
      where m.name = 'Renault' and mo.name = 'Clio' and g.name = 'Clio IV' limit 1`,
  );
  const expiryHours = Number(await setting("request.expiry_hours"));
  const termsVersion = String(await setting("customer.terms_version"));
  const requestId = randomUUID();
  const email = `client-${randomInt(1e9)}@client.example.test`;
  await db.transaction((tx) => [
    tx.query(
      `insert into requests (id, access_token_hash, access_token_encrypted, status, language, country_code, make_id, model_id,
          generation_id, energy, vehicle_type, latitude, longitude, location_label, availability, terms_version, sent_at, expires_at)
       values ($1, $2, $3, 'sent', $4, 'FR', $5, $6, $7, 'diesel', 'car', $8, $9, 'Angers', $10, $11, now(),
          now() + make_interval(hours => $12))`,
      [
        requestId,
        sha256(token),
        sealToken(token),
        locale,
        vehicle!.make_id,
        vehicle!.model_id,
        vehicle!.generation_id,
        ANGERS.latitude,
        ANGERS.longitude,
        contact.availability ?? null,
        termsVersion,
        expiryHours,
      ],
    ),
    tx.query("insert into request_items (request_id, key, position) values ($1, $2, 0)", [requestId, `item:${garage.item}`]),
    tx.query("insert into customers (request_id, name, email, phone, language) values ($1, 'Ana', $2, $3, $4)", [
      requestId,
      email,
      contact.phone ?? null,
      locale,
    ]),
    tx.query(
      `insert into request_recipients (request_id, garage_id, status, covered, total, distance_km, sent_at)
       values ($1, $2, 'sent', array[0]::smallint[], 1, 0, now())`,
      [requestId, garage.id],
    ),
  ]);
  return { requestId, token, email };
}

/** Devis du garage (prix TTC en euros, pièces disponibles, créneaux) : état laissé par saveQuote. */
export async function seedQuote(garage: Pick<SeededGarage, "id">, requestId: string, priceEuros: number, slots: Date[]): Promise<string> {
  const quoteId = randomUUID();
  // hardcode-ok: centimes par euro
  const priceMinor = Math.round(priceEuros * 100);
  await sql().transaction((tx) => [
    tx.query(
      `insert into quotes (id, request_id, garage_id, price_minor, currency, vat_rate_percent, parts_availability)
       select $1, $2, $3, $4, c.currency, c.vat_rate_percent, 'available' from countries c where c.code = 'FR'`,
      [quoteId, requestId, garage.id, priceMinor],
    ),
    tx.query("insert into quote_slots (quote_id, position, starts_at) select $1, ordinality - 1, s from unnest($2::timestamptz[]) with ordinality as s", [
      quoteId,
      slots.map((slot) => slot.toISOString()),
    ]),
    tx.query("update request_recipients set status = 'answered', responded_at = now() where request_id = $1 and garage_id = $2", [requestId, garage.id]),
    tx.query("update requests set status = 'answered', updated_at = now() where id = $1 and status = 'sent'", [requestId]),
  ]);
  return quoteId;
}

/** Créneau à `hour`:`minute` heure de Paris dans `days` jours (UTC en base, comme zonedLocalToUtc). */
export function parisSlot(days: number, hour: number, minute = 0): Date {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(Date.now() + days * 86_400_000), // hardcode-ok: millisecondes par jour
  );
  const guess = new Date(`${day}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`);
  const parisHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(guess));
  return new Date(guess.getTime() - (parisHour - hour) * 3_600_000); // hardcode-ok: millisecondes par heure
}

/**
 * Enregistre `count` actions pour une adresse IP (empreinte HMAC comme lib/rate-limit) : le test n'effectue à l'écran
 * que les dernières avant la limite, puis vérifie le refus.
 */
export async function fillRateLimit(action: string, ip: string, count: number): Promise<void> {
  const secret = process.env.RATE_LIMIT_IP_SECRET;
  if (!secret) throw new Error("RATE_LIMIT_IP_SECRET manquante pour les tests e2e");
  const subjectHash = createHmac("sha256", Buffer.from(secret, "base64")).update(ip, "utf8").digest("hex");
  await sql().query("insert into rate_limit_hits (action, subject_hash) select $1, $2 from generate_series(1, $3)", [action, subjectHash, count]);
}
