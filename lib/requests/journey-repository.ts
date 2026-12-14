import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import type { Catalog } from "@/lib/catalog/applicability";
import { getDb } from "@/lib/db/client";
import { customers, garages, requestAiAnalyses, requestItems, requestRecipients, requests } from "@/lib/db/schema";
import type { GarageMatch } from "@/lib/garages/matching";
import type { ContactInput } from "./journey";

/** Libellé d'une panne dans la langue du catalogue chargé ; null : panne « à préciser » ou entrée retirée. */
export function issueLabel(key: string | null, catalog: Catalog): string | null {
  if (key === null) return null;
  const [type, name] = key.split(":");
  const list = type === "item" ? catalog.items : type === "symptom" ? catalog.symptoms : [];
  return list.find((entry) => entry.key === name)?.label ?? null;
}

/** Pannes du catalogue choisies (ordre du choix). */
export async function listRequestItems(requestId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ key: requestItems.key })
    .from(requestItems)
    .where(eq(requestItems.requestId, requestId))
    .orderBy(asc(requestItems.position));
  return rows.map((row) => row.key);
}

/** Propositions confirmées de la dernière analyse IA (null : pas d'analyse). */
export async function latestConfirmation(requestId: string): Promise<{ confirmedKeys: string[] | null } | null> {
  const [row] = await getDb()
    .select({ confirmedKeys: requestAiAnalyses.confirmedKeys })
    .from(requestAiAnalyses)
    .where(eq(requestAiAnalyses.requestId, requestId))
    .orderBy(sql`${requestAiAnalyses.createdAt} desc`, sql`${requestAiAnalyses.id} desc`)
    .limit(1);
  if (!row) return null;
  return { confirmedKeys: Array.isArray(row.confirmedKeys) ? (row.confirmedKeys as string[]) : null };
}

/** Le choix des garages dépend des pannes et du lieu : il est effacé quand ils changent (brouillon seulement). */
const clearSelection = (requestId: string) =>
  getDb()
    .delete(requestRecipients)
    .where(and(eq(requestRecipients.requestId, requestId), eq(requestRecipients.status, "selected")));

export async function saveRequestItems(requestId: string, keys: readonly string[]): Promise<void> {
  const db = getDb();
  await db.batch([
    db.delete(requestItems).where(eq(requestItems.requestId, requestId)),
    db.insert(requestItems).values(keys.map((key, position) => ({ requestId, key, position }))),
    clearSelection(requestId),
    db.update(requests).set({ updatedAt: sql`now()` }).where(eq(requests.id, requestId)),
  ]);
}

export async function saveRequestLocation(
  requestId: string,
  location: { latitude: number; longitude: number; label: string | null },
): Promise<void> {
  const db = getDb();
  await db.batch([
    db
      .update(requests)
      .set({ latitude: location.latitude, longitude: location.longitude, locationLabel: location.label, updatedAt: sql`now()` })
      .where(and(eq(requests.id, requestId), eq(requests.status, "draft"))),
    clearSelection(requestId),
  ]);
}

/** Garages choisis parmi ceux proposés, avec ce qu'ils couvrent (« couvre 1 sur 2 ») et la distance. */
export async function saveGarageSelection(requestId: string, matches: readonly GarageMatch[]): Promise<void> {
  const db = getDb();
  await db.batch([
    clearSelection(requestId),
    db.insert(requestRecipients).values(
      matches.map((match) => ({
        requestId,
        garageId: match.garage.id,
        covered: match.covered,
        total: match.total,
        distanceKm: match.garage.distanceKm == null ? null : Math.round(match.garage.distanceKm),
      })),
    ),
  ]);
}

export async function listRecipients(requestId: string) {
  return getDb()
    .select({
      garageId: requestRecipients.garageId,
      status: requestRecipients.status,
      declineReason: requestRecipients.declineReason,
      covered: requestRecipients.covered,
      total: requestRecipients.total,
      distanceKm: requestRecipients.distanceKm,
      name: garages.name,
      slug: garages.slug,
      city: garages.city,
      email: garages.email,
      language: garages.language,
    })
    .from(requestRecipients)
    .innerJoin(garages, eq(garages.id, requestRecipients.garageId))
    .where(eq(requestRecipients.requestId, requestId))
    .orderBy(asc(requestRecipients.createdAt), asc(garages.name));
}

/**
 * Envoi (fin de F4) : brouillon → envoyée, une seule fois (un double envoi ne renvoie rien). Contact enregistré,
 * garages choisis → destinataires, expiration à sent_at + request.expiry_hours.
 */
export async function markRequestSent(
  requestId: string,
  input: { contact: ContactInput; language: string; termsVersion: string; expiryHours: number },
): Promise<boolean> {
  const db = getDb();
  const [sent] = await db
    .update(requests)
    .set({
      status: "sent",
      sentAt: sql`now()`,
      expiresAt: sql`now() + make_interval(hours => ${input.expiryHours})`,
      availability: input.contact.availability,
      termsVersion: input.termsVersion,
      updatedAt: sql`now()`,
    })
    .where(and(eq(requests.id, requestId), eq(requests.status, "draft")))
    .returning({ id: requests.id });
  if (!sent) return false;
  await db.batch([
    db.insert(customers).values({
      requestId,
      name: input.contact.name,
      email: input.contact.email,
      phone: input.contact.phone,
      whatsappOptIn: input.contact.whatsappOptIn,
      language: input.language,
    }).onConflictDoNothing(),
    db
      .update(requestRecipients)
      .set({ status: "sent", sentAt: sql`now()` })
      .where(and(eq(requestRecipients.requestId, requestId), eq(requestRecipients.status, "selected"))),
  ]);
  return true;
}

export async function getCustomer(requestId: string) {
  const [row] = await getDb().select().from(customers).where(eq(customers.requestId, requestId)).limit(1);
  return row ?? null;
}

/**
 * Expiration (F4) : demandes envoyées sans réponse dont le délai est passé → « expirée », destinataires aussi.
 * `requestId` : une seule demande (vérifiée à l'ouverture de son lien de suivi) ; sinon toutes (tâche planifiée).
 * Renvoie les demandes expirées par cet appel (pour prévenir l'automobiliste).
 */
export async function expireOverdueRequests(requestId?: string): Promise<{ id: string; accessTokenEncrypted: string | null }[]> {
  const db = getDb();
  const expired = await db
    .update(requests)
    .set({ status: "expired", updatedAt: sql`now()` })
    .where(
      and(
        eq(requests.status, "sent"),
        lte(requests.expiresAt, sql`now()`),
        ...(requestId ? [eq(requests.id, requestId)] : []),
      ),
    )
    .returning({ id: requests.id, accessTokenEncrypted: requests.accessTokenEncrypted });
  if (expired.length > 0) {
    await db
      .update(requestRecipients)
      .set({ status: "expired" })
      .where(
        and(
          inArray(
            requestRecipients.requestId,
            expired.map((row) => row.id),
          ),
          eq(requestRecipients.status, "sent"),
        ),
      );
  }
  return expired;
}
