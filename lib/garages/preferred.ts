import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { visibleToCustomers } from "@/lib/garages/visibility";
import { garages } from "@/lib/db/schema";

/**
 * Garage choisi depuis sa page publique (« Demander un devis ») : retenu dans un cookie de session (adresse de la page,
 * aucune donnée personnelle) jusqu'à la création de la demande, qui l'enregistre (requests.preferred_garage_id).
 */
export const PREFERRED_GARAGE_COOKIE = "preferred_garage";

export async function rememberPreferredGarage(slug: string): Promise<void> {
  (await cookies()).set(PREFERRED_GARAGE_COOKIE, slug, { httpOnly: true, secure: true, sameSite: "lax", path: "/" });
}

export async function forgetPreferredGarage(): Promise<void> {
  (await cookies()).delete(PREFERRED_GARAGE_COOKIE);
}

/** Garage retenu, s'il est toujours validé. */
export async function preferredGarage(): Promise<{ id: number; name: string; slug: string } | null> {
  const slug = (await cookies()).get(PREFERRED_GARAGE_COOKIE)?.value;
  if (!slug) return null;
  const [row] = await getDb()
    .select({ id: garages.id, name: garages.name, slug: garages.slug })
    .from(garages)
    .where(and(eq(garages.slug, slug), visibleToCustomers()))
    .limit(1);
  return row ?? null;
}
