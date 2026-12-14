import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { garageHours, garageLanguages, garages, garageServices } from "@/lib/db/schema";
import { normalizeTime, type OpeningInterval, type ProfileInput, type Slot, type Weekday } from "./profile";

export interface GarageProfile {
  hours: OpeningInterval[];
  serviceIds: number[];
  languages: string[];
  /** Null : jamais enregistré (valeur par défaut garage.radius_default_km). */
  radiusKm: number | null;
}

export async function getGarageProfile(garageId: number): Promise<GarageProfile> {
  const db = getDb();
  const [hours, services, languages, [garage]] = await Promise.all([
    db
      .select()
      .from(garageHours)
      .where(eq(garageHours.garageId, garageId))
      .orderBy(asc(garageHours.weekday), asc(garageHours.slot)),
    db.select({ itemId: garageServices.itemId }).from(garageServices).where(eq(garageServices.garageId, garageId)),
    db
      .select({ language: garageLanguages.language })
      .from(garageLanguages)
      .where(eq(garageLanguages.garageId, garageId))
      .orderBy(asc(garageLanguages.language)),
    db.select({ radiusKm: garages.radiusKm }).from(garages).where(eq(garages.id, garageId)).limit(1),
  ]);
  return {
    hours: hours.map((row) => ({
      weekday: row.weekday as Weekday,
      slot: row.slot as Slot,
      opensAt: normalizeTime(row.opensAt) ?? row.opensAt,
      closesAt: normalizeTime(row.closesAt) ?? row.closesAt,
    })),
    serviceIds: services.map((row) => row.itemId),
    languages: languages.map((row) => row.language),
    radiusKm: garage?.radiusKm ?? null,
  };
}

/** Remplace le profil en une transaction (horaires, prestations, langues, rayon). */
export async function saveGarageProfile(garageId: number, input: ProfileInput): Promise<void> {
  const db = getDb();
  await db.batch([
    db.delete(garageHours).where(eq(garageHours.garageId, garageId)),
    db.delete(garageServices).where(eq(garageServices.garageId, garageId)),
    db.delete(garageLanguages).where(eq(garageLanguages.garageId, garageId)),
    ...(input.hours.length > 0
      ? [db.insert(garageHours).values(input.hours.map((interval) => ({ garageId, ...interval })))]
      : []),
    ...(input.serviceIds.length > 0
      ? [db.insert(garageServices).values(input.serviceIds.map((itemId) => ({ garageId, itemId })))]
      : []),
    ...(input.languages.length > 0
      ? [db.insert(garageLanguages).values(input.languages.map((language) => ({ garageId, language })))]
      : []),
    db.update(garages).set({ radiusKm: input.radiusKm }).where(eq(garages.id, garageId)),
  ]);
}

/** Garage visible publiquement (statut « validé » seulement), par l'adresse de sa page. */
export async function getPublicGarage(slug: string) {
  const [garage] = await getDb()
    .select({
      id: garages.id,
      slug: garages.slug,
      name: garages.name,
      address: garages.address,
      postalCode: garages.postalCode,
      city: garages.city,
      countryCode: garages.countryCode,
      latitude: garages.latitude,
      longitude: garages.longitude,
      locationSource: garages.locationSource,
    })
    .from(garages)
    .where(and(eq(garages.slug, slug), eq(garages.status, "validated")))
    .limit(1);
  if (!garage) return null;
  return { ...garage, profile: await getGarageProfile(garage.id) };
}
