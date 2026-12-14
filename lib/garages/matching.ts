import type { Energy } from "@/lib/vehicles/selection";
import type { GarageKind, Specialty } from "./capabilities";

/**
 * F4 — choix des garages proposés pour une demande (fonctions pures, testées).
 *
 * Une demande compte une ou plusieurs pannes : entrées du catalogue (« item:<clé> », « symptom:<clé> ») ou panne
 * « à préciser » (description libre non rattachée au catalogue, clé null).
 *
 * Un garage est proposé si son profil est complet (lib/garages/completeness.ts), s'il est compatible avec le véhicule
 * ET couvre au moins une panne :
 * - compatible : énergie du véhicule parmi ses énergies acceptées, type de véhicule parmi ses types acceptés
 *   (null côté garage : profil jamais enregistré, rien n'est accepté ; null côté demande : type non précisé) ;
 * - couvre une panne du catalogue : il propose au moins une des prestations concernées (la pièce elle-même, ou une
 *   des pièces probables du symptôme) ET, s'il est spécialiste, la panne relève d'un de ses domaines ;
 * - couvre une panne « à préciser » : seulement s'il est généraliste (le domaine ne peut pas être vérifié).
 *
 * Une panne relève d'un domaine (paramètre garage.specialties) si l'entrée elle-même, son système, ou (symptôme)
 * l'une de ses pièces probables figure dans les entrées du domaine.
 *
 * Tri : spécialistes d'un domaine demandé d'abord, puis nombre de pannes couvertes, puis marque de spécialité du
 * véhicule (sans exclure les autres), puis distance, puis identifiant (ordre stable).
 */
export interface CatalogRefs {
  /** Pièce → clé de son système. */
  items: ReadonlyMap<string, string>;
  /** Symptôme → système et pièces probables. */
  symptoms: ReadonlyMap<string, { system: string; items: readonly string[] }>;
}

export type SpecialtyEntries = Partial<Record<Specialty, readonly string[]>>;

export interface MatchRequest {
  energy: Energy;
  vehicleType: string | null;
  makeId: number;
  /** Pannes, dans l'ordre de la demande ; null = panne « à préciser ». */
  issues: readonly (string | null)[];
}

export interface GarageCapabilities {
  id: number;
  /** Null : profil jamais enregistré (jamais proposé). */
  kind: GarageKind | null;
  specialties: readonly string[];
  acceptedEnergies: readonly Energy[] | null;
  acceptedVehicleTypes: readonly string[] | null;
  /** Prestations proposées, clés des pièces du catalogue. */
  serviceItems: ReadonlySet<string>;
  brandMakeIds: readonly number[];
  /** Distance au client en km, si connue. */
  distanceKm?: number | null;
}

export interface GarageMatch<G extends GarageCapabilities = GarageCapabilities> {
  garage: G;
  /** Indices des pannes couvertes (dans l'ordre de la demande). */
  covered: number[];
  /** Nombre total de pannes de la demande (« couvre 1 sur 2 »). */
  total: number;
  /** Spécialiste d'un domaine dont relève au moins une panne de la demande. */
  specialistMatch: boolean;
  /** Le véhicule est d'une de ses marques de spécialité. */
  brandMatch: boolean;
}

/** Pièces concernées par une entrée du catalogue (la pièce, ou les pièces probables du symptôme). */
export function relatedItems(key: string, catalog: CatalogRefs): string[] {
  const [kind, name = ""] = key.split(":");
  if (kind === "item") return catalog.items.has(name) ? [name] : [];
  if (kind === "symptom") return [...(catalog.symptoms.get(name)?.items ?? [])];
  return [];
}

/** Domaines dont relève une entrée du catalogue. */
export function specialtiesOf(key: string, catalog: CatalogRefs, specialties: SpecialtyEntries): Specialty[] {
  const [kind, name = ""] = key.split(":");
  const system = kind === "item" ? catalog.items.get(name) : kind === "symptom" ? catalog.symptoms.get(name)?.system : undefined;
  if (system === undefined) return [];
  const references = new Set([key, `system:${system}`, ...relatedItems(key, catalog).flatMap((item) => [`item:${item}`, `system:${catalog.items.get(item)}`])]);
  return (Object.entries(specialties) as [Specialty, readonly string[]][])
    .filter(([, entries]) => entries.some((entry) => references.has(entry)))
    .map(([specialty]) => specialty);
}

export function isCompatible(garage: GarageCapabilities, request: Pick<MatchRequest, "energy" | "vehicleType">): boolean {
  // Profil jamais enregistré : rien n'est accepté (un garage incomplet n'est jamais proposé).
  if (!garage.acceptedEnergies?.includes(request.energy)) return false;
  if (!garage.acceptedVehicleTypes) return false;
  if (request.vehicleType && !garage.acceptedVehicleTypes.includes(request.vehicleType)) return false;
  return true;
}

export function coversIssue(garage: GarageCapabilities, issue: string | null, catalog: CatalogRefs, specialties: SpecialtyEntries): boolean {
  if (garage.kind === null) return false;
  if (issue === null) return garage.kind === "general";
  if (!relatedItems(issue, catalog).some((item) => garage.serviceItems.has(item))) return false;
  if (garage.kind === "general") return true;
  const domains = specialtiesOf(issue, catalog, specialties);
  return garage.specialties.some((specialty) => (domains as string[]).includes(specialty));
}

export function matchGarages<G extends GarageCapabilities>(
  request: MatchRequest,
  garages: readonly G[],
  catalog: CatalogRefs,
  specialties: SpecialtyEntries,
): GarageMatch<G>[] {
  const requested = new Set(request.issues.flatMap((issue) => (issue === null ? [] : specialtiesOf(issue, catalog, specialties))));
  return garages
    .filter((garage) => isCompatible(garage, request))
    .map((garage) => ({
      garage,
      covered: request.issues.flatMap((issue, index) => (coversIssue(garage, issue, catalog, specialties) ? [index] : [])),
      total: request.issues.length,
      specialistMatch: garage.kind === "specialist" && garage.specialties.some((specialty) => requested.has(specialty as Specialty)),
      brandMatch: garage.brandMakeIds.includes(request.makeId),
    }))
    .filter((match) => match.covered.length > 0)
    .sort(
      (a, b) =>
        Number(b.specialistMatch) - Number(a.specialistMatch) ||
        b.covered.length - a.covered.length ||
        Number(b.brandMatch) - Number(a.brandMatch) ||
        (a.garage.distanceKm ?? Number.POSITIVE_INFINITY) - (b.garage.distanceKm ?? Number.POSITIVE_INFINITY) ||
        a.garage.id - b.garage.id,
    );
}
