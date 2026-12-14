import { and, eq, gt, sql } from "drizzle-orm";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { geocodeLookups } from "@/lib/db/schema";
import { getIntegrationEnv } from "@/lib/env";
import { normalizeText } from "@/lib/text/normalize";
import { createFrenchGeocoder, queryText } from "./adapters/fr-geoplateforme";
import type { AddressQuery, GeocodeResult, Geocoder, GeoPoint } from "./types";

export type { AddressQuery, GeocodeResult, GeoPoint } from "./types";

/** Service de géocodage du pays, ou null si aucun n'est branché (seule la France l'est). */
async function geocoderFor(countryCode: string): Promise<Geocoder | null> {
  if (countryCode !== "FR") return null;
  const env = getIntegrationEnv();
  const config = getConfig();
  const [timeoutMs, minScore] = await Promise.all([config.getSetting("geocoder.timeout_ms"), config.getSetting("geocoder.min_score")]);
  return createFrenchGeocoder({ baseUrl: env.GEOCODER_FR_URL, userAgent: env.GEOCODER_USER_AGENT, timeoutMs, minScore });
}

/** Clé de cache : adresse complète normalisée (casse, accents, ponctuation). */
export function geocodeCacheKey(query: AddressQuery): string {
  return normalizeText(queryText(query));
}

/**
 * Géocodage d'une adresse : cache d'abord (geocoder.cache_days), service ensuite. « Trouvé » et « introuvable » sont
 * mis en cache ; « indisponible » ne l'est pas.
 */
export async function geocodeAddress(countryCode: string, query: AddressQuery): Promise<GeocodeResult> {
  const queryKey = geocodeCacheKey(query);
  const db = getDb();
  const days = await getConfig().getSetting("geocoder.cache_days");
  const [cached] = await db
    .select({ result: geocodeLookups.result })
    .from(geocodeLookups)
    .where(
      and(
        eq(geocodeLookups.countryCode, countryCode),
        eq(geocodeLookups.queryKey, queryKey),
        gt(geocodeLookups.fetchedAt, sql`now() - make_interval(days => ${days})`),
      ),
    )
    .limit(1);
  if (cached) return cached.result ? { status: "found", point: cached.result as GeoPoint } : { status: "not_found" };

  const geocoder = await geocoderFor(countryCode);
  if (!geocoder) return { status: "unavailable" };
  const result = await geocoder.geocode(query);
  if (result.status !== "unavailable") {
    const point = result.status === "found" ? result.point : null;
    await db
      .insert(geocodeLookups)
      .values({ countryCode, queryKey, result: point })
      .onConflictDoUpdate({
        target: [geocodeLookups.countryCode, geocodeLookups.queryKey],
        set: { result: point, fetchedAt: sql`now()` },
      });
  }
  return result;
}
