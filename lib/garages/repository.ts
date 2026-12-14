import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { garages } from "@/lib/db/schema";
import type { CompanyRecord } from "@/lib/company-registry/types";
import type { Eligibility } from "./eligibility";
import { garageSlugBase } from "./slug";

export interface NewGarage {
  countryCode: string;
  registryId: string;
  name: string;
  email: string;
  language: string;
  termsVersion: string;
  /** Données du registre, ou null si le SIRET n'y figure pas (adresse saisie par le garage). */
  record: CompanyRecord | null;
  manualAddress?: { address: string; postalCode: string; city: string };
  eligibility: Eligibility;
}

export async function garageExists(countryCode: string, registryId: string): Promise<boolean> {
  const rows = await getDb()
    .select({ id: garages.id })
    .from(garages)
    .where(and(eq(garages.countryCode, countryCode), eq(garages.registryId, registryId)))
    .limit(1);
  return rows.length > 0;
}

export async function findGarageByEmail(email: string) {
  const [row] = await getDb()
    .select({ id: garages.id, status: garages.status, language: garages.language })
    .from(garages)
    .where(eq(garages.email, email))
    .limit(1);
  return row ?? null;
}

// hardcode-ok: octets aléatoires du suffixe ajouté à une adresse publique déjà prise (8 caractères hexadécimaux)
const SLUG_SUFFIX_BYTES = 4;

const withSuffix = (base: string) => `${base}-${randomBytes(SLUG_SUFFIX_BYTES).toString("hex")}`;

/** Adresse de page publique libre : « nom-ville », sinon « nom-ville-<suffixe aléatoire> ». */
async function freeSlug(name: string, city: string | null): Promise<string> {
  const base = garageSlugBase(name, city);
  const taken = await getDb().select({ slug: garages.slug }).from(garages).where(eq(garages.slug, base)).limit(1);
  return taken.length === 0 ? base : withSuffix(base);
}

/** Nom de la contrainte violée par une erreur PostgreSQL (directe ou enveloppée par Drizzle), ou null. */
function violatedConstraint(error: unknown): string | null {
  for (let current: unknown = error; current && typeof current === "object"; current = (current as { cause?: unknown }).cause) {
    const constraint = (current as { constraint?: unknown }).constraint;
    if (typeof constraint === "string") return constraint;
  }
  return null;
}

/** Crée le garage avec le statut issu des contrôles automatiques. Renvoie son identifiant. */
export async function createGarage(input: NewGarage): Promise<number> {
  const city = input.record?.city ?? input.manualAddress?.city ?? null;
  const slug = await freeSlug(input.name, city);
  try {
    return await insertGarage(input, city, slug);
  } catch (error) {
    // Deux inscriptions simultanées du même nom dans la même ville : la seconde prend un suffixe.
    if (violatedConstraint(error) !== "garages_slug_unique") throw error;
    return insertGarage(input, city, withSuffix(slug.replace(/-[0-9a-f]{8}$/, "")));
  }
}

async function insertGarage(input: NewGarage, city: string | null, slug: string): Promise<number> {
  const { record, manualAddress } = input;
  const [row] = await getDb()
    .insert(garages)
    .values({
      slug,
      countryCode: input.countryCode,
      registryId: input.registryId,
      name: input.name,
      legalName: record?.legalName ?? null,
      address: record?.address ?? manualAddress?.address ?? "",
      postalCode: record?.postalCode ?? manualAddress?.postalCode ?? null,
      city,
      latitude: record?.latitude ?? null,
      longitude: record?.longitude ?? null,
      locationSource: record?.latitude != null && record.longitude != null ? "registry" : null,
      activityCodes: record?.activityCodes ?? [],
      fromRegistry: record !== null,
      verifiedAt: record ? new Date() : null,
      status: input.eligibility.status,
      reviewReasons: input.eligibility.reasons,
      email: input.email,
      language: input.language,
      termsVersion: input.termsVersion,
      termsAcceptedAt: new Date(),
    })
    .returning({ id: garages.id });
  return row!.id;
}

export async function getGarage(id: number) {
  const [row] = await getDb()
    .select({
      id: garages.id,
      name: garages.name,
      registryId: garages.registryId,
      address: garages.address,
      postalCode: garages.postalCode,
      city: garages.city,
      countryCode: garages.countryCode,
      status: garages.status,
      reviewReasons: garages.reviewReasons,
      proofRequestedAt: garages.proofRequestedAt,
      email: garages.email,
      language: garages.language,
      slug: garages.slug,
      latitude: garages.latitude,
      longitude: garages.longitude,
      locationSource: garages.locationSource,
      geocodedAt: garages.geocodedAt,
      radiusKm: garages.radiusKm,
    })
    .from(garages)
    .where(eq(garages.id, id))
    .limit(1);
  return row ?? null;
}
