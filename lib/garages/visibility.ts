import { and, eq, exists, isNotNull, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { garageHours, garages } from "@/lib/db/schema";

/** Règle du profil complet (lib/garages/completeness.ts) en SQL, pour les requêtes sur `garages`. */
export function profileComplete(): SQL {
  return and(
    isNotNull(garages.kind),
    sql`cardinality(${garages.acceptedEnergies}) > 0`,
    sql`cardinality(${garages.acceptedVehicleTypes}) > 0`,
    exists(getDb().select({ one: sql`1` }).from(garageHours).where(eq(garageHours.garageId, garages.id))),
  )!;
}

/** Garage visible des automobilistes : validé et profil complet (page publique, garages proposés, « Demander un devis »). */
export function visibleToCustomers(): SQL {
  return and(eq(garages.status, "validated"), profileComplete())!;
}
