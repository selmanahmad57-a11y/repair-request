import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { dataSources, vehicleGenerations, vehicleMakes, vehicleModels, vehicleVariants } from "@/lib/db/schema";
import type { Energy } from "./selection";

/** Accès en lecture au référentiel véhicules (lignes actives uniquement). */
export async function listMakes() {
  return getDb()
    .select({ id: vehicleMakes.id, name: vehicleMakes.name })
    .from(vehicleMakes)
    .where(eq(vehicleMakes.active, true))
    .orderBy(asc(vehicleMakes.name));
}

export async function listModels(makeId: number) {
  return getDb()
    .select({ id: vehicleModels.id, name: vehicleModels.name })
    .from(vehicleModels)
    .where(and(eq(vehicleModels.makeId, makeId), eq(vehicleModels.active, true)))
    .orderBy(asc(vehicleModels.name));
}

export async function listGenerations(modelId: number) {
  return getDb()
    .select({
      id: vehicleGenerations.id,
      name: vehicleGenerations.name,
      yearStart: vehicleGenerations.yearStart,
      yearEnd: vehicleGenerations.yearEnd,
    })
    .from(vehicleGenerations)
    .where(and(eq(vehicleGenerations.modelId, modelId), eq(vehicleGenerations.active, true)))
    .orderBy(asc(vehicleGenerations.sortOrder), asc(vehicleGenerations.id));
}

/** Versions connues pour un modèle (et une génération si précisée) et une énergie. */
export async function listVariants(modelId: number, generationId: number | null, energy: Energy) {
  return getDb()
    .select({
      id: vehicleVariants.id,
      label: vehicleVariants.label,
      displacementCc: vehicleVariants.displacementCc,
      powerKw: vehicleVariants.powerKw,
    })
    .from(vehicleVariants)
    .where(
      and(
        eq(vehicleVariants.modelId, modelId),
        generationId === null ? isNull(vehicleVariants.generationId) : eq(vehicleVariants.generationId, generationId),
        eq(vehicleVariants.energy, energy),
        eq(vehicleVariants.active, true),
      ),
    )
    .orderBy(asc(vehicleVariants.label));
}

export async function listDataSources() {
  return getDb().select().from(dataSources).orderBy(asc(dataSources.key));
}
