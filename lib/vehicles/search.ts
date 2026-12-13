import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { vehicleEnergyTerms, vehicleGenerations, vehicleMakes, vehicleModels, vehicleSearchEntries } from "@/lib/db/schema";
import { parseVehicleQuery } from "./search-text";
import type { Energy } from "./selection";

export interface VehicleSuggestion {
  makeId: number;
  makeName: string;
  modelId: number;
  modelName: string;
  generationId: number | null;
  generationName: string | null;
  yearStart: number | null;
  yearEnd: number | null;
  /** Énergie reconnue dans la requête, la même pour toutes les suggestions. */
  energy: Energy | null;
}

const loadEnergyTerms = cache(async () => {
  const rows = await getDb().select().from(vehicleEnergyTerms);
  return new Map(rows.map((row) => [row.term, row.energy]));
});

/**
 * Recherche plein texte des véhicules (F1) : « clio 4 diesel » → Renault Clio IV, énergie diesel.
 * Tolérante aux accents (normalisation identique à l'index) et aux fautes (similarité de trigrammes pg_trgm).
 * Classement : nombres demandés présents (« 4 », « 208 »), puis similarité, puis texte le plus court.
 */
export async function searchVehicles(raw: string): Promise<VehicleSuggestion[]> {
  const config = getConfig();
  const [minLength, maxSuggestions, minSimilarity, typoMinLength, energyTerms] = await Promise.all([
    config.getSetting("search.min_query_length"),
    config.getSetting("search.max_suggestions"),
    config.getSetting("search.vehicle_min_similarity"),
    config.getSetting("search.typo_min_word_length"),
    loadEnergyTerms(),
  ]);
  const query = parseVehicleQuery(raw, energyTerms, { typoMinLength });
  if (query.text.length < minLength) return [];

  const similarity = sql<number>`word_similarity(${query.text}, ${vehicleSearchEntries.searchText})`;
  // Nombre de nombres de la requête présents comme mots entiers dans le texte indexé.
  const padded = sql`' ' || ${vehicleSearchEntries.searchText} || ' '`;
  const numberMatches: SQL[] = query.numbers.length
    ? [desc(sql`(${sql.join(query.numbers.map((n) => sql`(${padded} like ${`% ${n} %`})::int`), sql` + `)})`)]
    : [];

  const rows = await getDb()
    .select({
      makeId: vehicleSearchEntries.makeId,
      makeName: vehicleMakes.name,
      modelId: vehicleSearchEntries.modelId,
      modelName: vehicleModels.name,
      generationId: vehicleSearchEntries.generationId,
      generationName: vehicleGenerations.name,
      yearStart: sql<number | null>`coalesce(${vehicleGenerations.yearStart}, ${vehicleModels.yearStart})`,
      yearEnd: sql<number | null>`coalesce(${vehicleGenerations.yearEnd}, ${vehicleModels.yearEnd})`,
    })
    .from(vehicleSearchEntries)
    .innerJoin(vehicleMakes, eq(vehicleMakes.id, vehicleSearchEntries.makeId))
    .innerJoin(vehicleModels, eq(vehicleModels.id, vehicleSearchEntries.modelId))
    .leftJoin(vehicleGenerations, eq(vehicleGenerations.id, vehicleSearchEntries.generationId))
    .where(
      and(
        sql`${similarity} >= ${minSimilarity}`,
        eq(vehicleMakes.active, true),
        eq(vehicleModels.active, true),
        sql`(${vehicleGenerations.id} is null or ${vehicleGenerations.active})`,
      ),
    )
    .orderBy(
      ...numberMatches,
      desc(similarity),
      asc(sql`length(${vehicleSearchEntries.searchText})`),
      asc(vehicleMakes.sortOrder),
      asc(vehicleGenerations.sortOrder),
    )
    .limit(maxSuggestions);

  return rows.map((row) => ({ ...row, energy: query.energy }));
}
