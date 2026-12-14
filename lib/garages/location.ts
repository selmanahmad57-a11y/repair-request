import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { garages } from "@/lib/db/schema";
import { geocodeAddress } from "@/lib/geocoding";

export type LocateOutcome = "geocoded" | "not_found" | "unavailable";

/**
 * Coordonnées GPS du garage par géocodage de son adresse (France : Base Adresse Nationale), en remplacement de celles du
 * registre. Adresse introuvable : les coordonnées du registre sont gardées (s'il y en a). Service indisponible : rien
 * ne change et geocoded_at reste vide, pour réessayer à la prochaine occasion (enregistrement du profil).
 */
export async function locateGarage(garageId: number): Promise<LocateOutcome> {
  const db = getDb();
  const [garage] = await db
    .select({ countryCode: garages.countryCode, address: garages.address, postalCode: garages.postalCode, city: garages.city })
    .from(garages)
    .where(eq(garages.id, garageId))
    .limit(1);
  if (!garage || !garage.address) return "not_found";
  const result = await geocodeAddress(garage.countryCode, garage);
  if (result.status === "unavailable") return "unavailable";
  await db
    .update(garages)
    .set(
      result.status === "found"
        ? { latitude: result.point.latitude, longitude: result.point.longitude, locationSource: "geocoder", geocodedAt: new Date() }
        : { geocodedAt: new Date() },
    )
    .where(eq(garages.id, garageId));
  return result.status === "found" ? "geocoded" : "not_found";
}
