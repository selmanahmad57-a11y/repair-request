import { eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { garages, requests, vehicleGenerations, vehicleMakes, vehicleModels, vehicleVariants } from "@/lib/db/schema";
import type { ResolvedVehicle } from "@/lib/vehicles/resolve";
import { sealAccessToken } from "@/lib/plate";
import { generateAccessToken, hashAccessToken } from "./token";

export interface NewDraftRequest {
  language: string;
  countryCode: string;
  vehicle: ResolvedVehicle;
  /** Paramètre vehicle.types (F4 : seuls les garages qui acceptent ce type sont proposés). */
  vehicleType: string;
  /** Plaque déjà chiffrée (lib/plate), ou null. */
  plateEncrypted: string | null;
  /** Garage choisi depuis sa page publique, ou null. */
  preferredGarageId?: number | null;
}

/** Crée une demande en brouillon (fin de F1) et renvoie son jeton d'accès (jamais stocké en clair). */
export async function createDraftRequest(input: NewDraftRequest): Promise<string> {
  const { vehicle } = input;
  const token = generateAccessToken();
  const [row] = await getDb()
    .insert(requests)
    .values({
      accessTokenHash: hashAccessToken(token),
      accessTokenEncrypted: sealAccessToken(token),
      language: input.language,
      countryCode: input.countryCode,
      makeId: vehicle.make.id,
      modelId: vehicle.model.id,
      generationId: vehicle.generation?.id ?? null,
      variantId: vehicle.variant?.id ?? null,
      energy: vehicle.energy,
      vehicleType: input.vehicleType,
      displacementCc: vehicle.displacementCc,
      powerHp: vehicle.powerHp,
      plateEncrypted: input.plateEncrypted,
      preferredGarageId: input.preferredGarageId ?? null,
    })
    .returning({ id: requests.id });
  if (!row) throw new Error("Création de la demande impossible");
  return token;
}

/** Colonnes du résumé d'une demande. La plaque n'est jamais relue ici : seulement sa présence. */
const summaryColumns = {
  id: requests.id,
  status: requests.status,
  language: requests.language,
  countryCode: requests.countryCode,
  makeId: requests.makeId,
  modelId: requests.modelId,
  generationId: requests.generationId,
  makeName: vehicleMakes.name,
  modelName: vehicleModels.name,
  generationName: vehicleGenerations.name,
  variantLabel: vehicleVariants.label,
  energy: requests.energy,
  vehicleType: requests.vehicleType,
  displacementCc: sql<number | null>`coalesce(${vehicleVariants.displacementCc}, ${requests.displacementCc})`,
  powerHp: requests.powerHp,
  powerKw: vehicleVariants.powerKw,
  hasPlate: sql<boolean>`${requests.plateEncrypted} is not null`,
  preferredGarageId: requests.preferredGarageId,
  preferredGarageName: garages.name,
  preferredGarageSlug: garages.slug,
  latitude: requests.latitude,
  longitude: requests.longitude,
  locationLabel: requests.locationLabel,
  availability: requests.availability,
  sentAt: requests.sentAt,
  expiresAt: requests.expiresAt,
  createdAt: requests.createdAt,
};

function summaryQuery() {
  return getDb()
    .select(summaryColumns)
    .from(requests)
    .innerJoin(vehicleMakes, eq(vehicleMakes.id, requests.makeId))
    .innerJoin(vehicleModels, eq(vehicleModels.id, requests.modelId))
    .leftJoin(vehicleGenerations, eq(vehicleGenerations.id, requests.generationId))
    .leftJoin(vehicleVariants, eq(vehicleVariants.id, requests.variantId))
    .leftJoin(garages, eq(garages.id, requests.preferredGarageId));
}

/** Résumé d'une demande, retrouvée par son jeton. */
export async function getRequestSummaryByToken(token: string) {
  const [row] = await summaryQuery().where(eq(requests.accessTokenHash, hashAccessToken(token)));
  return row ?? null;
}

/** Résumé d'une demande par son identifiant interne (tâches planifiées, espace garage). */
export async function getRequestSummaryById(id: string) {
  const [row] = await summaryQuery().where(eq(requests.id, id));
  return row ?? null;
}
