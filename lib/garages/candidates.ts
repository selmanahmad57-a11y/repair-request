import { and, eq, inArray } from "drizzle-orm";
import type { Catalog } from "@/lib/catalog/applicability";
import { loadCatalog } from "@/lib/catalog/repository";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { visibleToCustomers } from "@/lib/garages/visibility";
import { garageBrands, garageLanguages, garages, garageServices, repairItems } from "@/lib/db/schema";
import { distanceKm, type Point } from "./distance";
import { matchGarages, type CatalogRefs, type GarageCapabilities, type GarageMatch, type MatchRequest } from "./matching";

/** Clés du catalogue (pièces → système, symptômes → système et pièces probables), pour le choix des garages. */
export function catalogRefs(catalog: Catalog): CatalogRefs {
  const systems = new Map(catalog.systems.map((system) => [system.id, system.key]));
  const items = new Map(catalog.items.map((item) => [item.id, item]));
  return {
    items: new Map(catalog.items.map((item) => [item.key, systems.get(item.systemId) ?? ""])),
    symptoms: new Map(
      catalog.symptoms.map((symptom) => [
        symptom.key,
        { system: systems.get(symptom.systemId) ?? "", items: symptom.itemIds.flatMap((id) => items.get(id)?.key ?? []) },
      ]),
    ),
  };
}

export interface CandidateGarage extends GarageCapabilities {
  name: string;
  slug: string;
  city: string | null;
  languages: string[];
}

/**
 * F4 — garages proposés pour une demande : garages validés du pays, dans leur rayon d'intervention si la position du
 * client est connue (S14), compatibles et couvrant au moins une panne (voir matching.ts), triés.
 */
export async function findGarageCandidates(
  request: MatchRequest & { countryCode: string; position?: Point | null },
): Promise<GarageMatch<CandidateGarage>[]> {
  const db = getDb();
  const config = getConfig();
  const country = await config.getCountry(request.countryCode);
  const [catalog, specialties, radiusDefault] = await Promise.all([
    loadCatalog(country.defaultLanguage),
    config.getSetting("garage.specialties"),
    config.getSetting("garage.radius_default_km"),
  ]);
  const rows = await db
    .select({
      id: garages.id,
      name: garages.name,
      slug: garages.slug,
      city: garages.city,
      kind: garages.kind,
      specialties: garages.specialties,
      acceptedEnergies: garages.acceptedEnergies,
      acceptedVehicleTypes: garages.acceptedVehicleTypes,
      latitude: garages.latitude,
      longitude: garages.longitude,
      radiusKm: garages.radiusKm,
    })
    .from(garages)
    .where(and(eq(garages.countryCode, request.countryCode), visibleToCustomers()));

  const position = request.position ?? null;
  type Located = (typeof rows)[number] & { distance: number | null };
  const located = rows.flatMap((row): Located[] => {
    if (!position) return [{ ...row, distance: null }];
    if (row.latitude === null || row.longitude === null) return [];
    const distance = distanceKm(position, { latitude: row.latitude, longitude: row.longitude });
    return distance <= (row.radiusKm ?? radiusDefault) ? [{ ...row, distance }] : [];
  });
  const ids = located.map((row) => row.id);
  if (ids.length === 0) return [];
  const [services, brands, languages] = await Promise.all([
    db
      .select({ garageId: garageServices.garageId, key: repairItems.key })
      .from(garageServices)
      .innerJoin(repairItems, eq(repairItems.id, garageServices.itemId))
      .where(inArray(garageServices.garageId, ids)),
    db.select().from(garageBrands).where(inArray(garageBrands.garageId, ids)),
    db.select().from(garageLanguages).where(inArray(garageLanguages.garageId, ids)),
  ]);
  const candidates: CandidateGarage[] = located.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    city: row.city,
    kind: row.kind,
    specialties: row.specialties,
    acceptedEnergies: row.acceptedEnergies,
    acceptedVehicleTypes: row.acceptedVehicleTypes,
    serviceItems: new Set(services.filter((s) => s.garageId === row.id).map((s) => s.key)),
    brandMakeIds: brands.filter((b) => b.garageId === row.id).map((b) => b.makeId),
    languages: languages.filter((l) => l.garageId === row.id).map((l) => l.language),
    distanceKm: row.distance,
  }));
  return matchGarages(request, candidates, catalogRefs(catalog), specialties);
}
