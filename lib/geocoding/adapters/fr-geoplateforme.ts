import { z } from "zod";
import type { AddressQuery, GeocodeResult, Geocoder, GeoPoint } from "../types";

/**
 * France — service de géocodage de la Géoplateforme (IGN), qui intègre l'API Adresse de la Base Adresse Nationale
 * (BAN). Conditions vérifiées le 14/12/2026 (adresse.data.gouv.fr/outils/api-doc/adresse, cartes.gouv.fr) :
 * - gratuit, sans clé ; au plus 50 requêtes/s par adresse IP, puis HTTP 429 (Retry-After) pendant 5 s ;
 * - données BAN sous Licence Ouverte 2.0 (data.gouv.fr) : réutilisation et stockage autorisés, source à citer ;
 * - l'ancienne adresse api-adresse.data.gouv.fr est dépréciée : on utilise https://data.geopf.fr/geocodage.
 * GET /search?q=…&postcode=…&index=address&limit=1&autocomplete=0 → GeoJSON, coordonnées [longitude, latitude].
 */
const responseSchema = z.object({
  features: z.array(
    z.object({
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
      properties: z.object({ label: z.string(), score: z.number() }),
    }),
  ),
});

/** Réponse du service → premier point au score suffisant, ou null. */
export function toGeoPoint(payload: unknown, minScore: number): GeoPoint | null {
  const parsed = responseSchema.safeParse(payload);
  const feature = parsed.success ? parsed.data.features[0] : undefined;
  if (!feature || feature.properties.score < minScore) return null;
  const [longitude, latitude] = feature.geometry.coordinates;
  return { latitude, longitude, score: feature.properties.score, label: feature.properties.label };
}

/** Texte envoyé au service : l'adresse, complétée du code postal et de la ville s'ils n'y figurent pas déjà. */
export function queryText(query: AddressQuery): string {
  const parts = [query.address];
  const lower = query.address.toLowerCase();
  if (query.postalCode && !lower.includes(query.postalCode.toLowerCase())) parts.push(query.postalCode);
  if (query.city && !lower.includes(query.city.toLowerCase())) parts.push(query.city);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export function createFrenchGeocoder(options: {
  baseUrl: string;
  userAgent: string;
  timeoutMs: number;
  minScore: number;
}): Geocoder {
  return {
    async geocode(query: AddressQuery): Promise<GeocodeResult> {
      const params = new URLSearchParams({ q: queryText(query), index: "address", limit: "1", autocomplete: "0" });
      if (query.postalCode) params.set("postcode", query.postalCode);
      try {
        const response = await fetch(`${options.baseUrl}/search?${params}`, {
          headers: { "User-Agent": options.userAgent, Accept: "application/json" },
          signal: AbortSignal.timeout(options.timeoutMs),
          cache: "no-store",
        });
        if (!response.ok) return { status: "unavailable" };
        const point = toGeoPoint(await response.json(), options.minScore);
        return point ? { status: "found", point } : { status: "not_found" };
      } catch {
        return { status: "unavailable" };
      }
    },
  };
}
