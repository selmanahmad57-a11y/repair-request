import { and, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import {
  adminSessions,
  appointments,
  companyLookups,
  garageLoginTokens,
  garageSessions,
  geocodeLookups,
  requestMedia,
  requests,
  searchMisses,
} from "@/lib/db/schema";
import { getStorage } from "@/lib/storage/provider";
import { purgeGarageProofs } from "./garage-proofs";

/**
 * §9 — purge selon les durées de conservation (paramètres retention.* et durées des caches), lancée par la tâche
 * planifiée /api/jobs/purge. Chaque sorte d'élément est traitée par lots de retention.purge_batch_size au plus : le
 * reste au passage suivant. Un fichier stocké est toujours supprimé avant la ligne qui permet de le retrouver.
 */
export type PurgeReport = {
  /** Photos et messages vocaux des demandes expirées, ou dont la demande a été supprimée. */
  requestMedia: number;
  /** Brouillons abandonnés (sans modification depuis retention.draft_days jours). */
  drafts: number;
  /** Demandes non abouties (expirées, annulées ou restées sans suite) depuis retention.unfinished_request_months. */
  unfinishedRequests: number;
  /** Plaques effacées retention.plate_days_after_appointment jours après le rendez-vous. */
  plates: number;
  searchMisses: number;
  companyLookups: number;
  geocodeLookups: number;
  garageLoginTokens: number;
  garageSessions: number;
  adminSessions: number;
  garageProofs: number;
};

const ago = (unit: "days" | "hours" | "months", amount: number) => sql`now() - make_interval(${sql.raw(unit)} => ${amount})`;

export async function runPurge(): Promise<PurgeReport> {
  const config = getConfig();
  const [batch, draftDays, unfinishedMonths, plateDays, missDays, registryHours, geocodeDays] = await Promise.all([
    config.getSetting("retention.purge_batch_size"),
    config.getSetting("retention.draft_days"),
    config.getSetting("retention.unfinished_request_months"),
    config.getSetting("retention.plate_days_after_appointment"),
    config.getSetting("retention.search_miss_days"),
    config.getSetting("garage.registry_cache_hours"),
    config.getSetting("geocoder.cache_days"),
  ]);
  const db = getDb();

  // Fichiers des demandes expirées, et ceux restés sans demande (demande supprimée directement en base).
  const expiredMedia = await db
    .select({ id: requestMedia.id, storageKey: requestMedia.storageKey })
    .from(requestMedia)
    .leftJoin(requests, eq(requests.id, requestMedia.requestId))
    .where(or(isNull(requestMedia.requestId), eq(requests.status, "expired")))
    .limit(batch);
  const mediaCount = await deleteMedia(expiredMedia);

  const drafts = await requestIds(and(eq(requests.status, "draft"), lt(requests.updatedAt, ago("days", draftDays))), batch);
  const unfinished = await requestIds(
    and(
      or(
        inArray(requests.status, ["expired", "cancelled"]),
        // Demande envoyée ou répondue, jamais conclue par un rendez-vous.
        and(inArray(requests.status, ["sent", "answered"]), lt(requests.sentAt, ago("months", unfinishedMonths))),
      ),
      lt(requests.updatedAt, ago("months", unfinishedMonths)),
    ),
    batch,
  );
  await deleteRequests([...drafts, ...unfinished]);

  // Plaque : effacée après le rendez-vous (la demande et le rendez-vous restent).
  const plates = await db
    .update(requests)
    .set({ plateEncrypted: null, updatedAt: sql`now()` })
    .where(
      and(
        isNotNull(requests.plateEncrypted),
        inArray(
          requests.id,
          db
            .select({ id: appointments.requestId })
            .from(appointments)
            .where(and(eq(appointments.status, "confirmed"), lt(appointments.startsAt, ago("days", plateDays)))),
        ),
      ),
    )
    .returning({ id: requests.id });

  const [misses, companies, geocodes, loginTokens, sessions, admins] = await db.batch([
    db.delete(searchMisses).where(lt(searchMisses.createdAt, ago("days", missDays))).returning({ id: searchMisses.id }),
    db.delete(companyLookups).where(lt(companyLookups.fetchedAt, ago("hours", registryHours))).returning({ id: companyLookups.registryId }),
    db.delete(geocodeLookups).where(lt(geocodeLookups.fetchedAt, ago("days", geocodeDays))).returning({ id: geocodeLookups.queryKey }),
    db
      .delete(garageLoginTokens)
      .where(or(lt(garageLoginTokens.expiresAt, sql`now()`), isNotNull(garageLoginTokens.usedAt)))
      .returning({ id: garageLoginTokens.id }),
    db.delete(garageSessions).where(lt(garageSessions.expiresAt, sql`now()`)).returning({ id: garageSessions.id }),
    db.delete(adminSessions).where(lt(adminSessions.expiresAt, sql`now()`)).returning({ id: adminSessions.id }),
  ]);

  return {
    requestMedia: mediaCount,
    drafts: drafts.length,
    unfinishedRequests: unfinished.length,
    plates: plates.length,
    searchMisses: misses.length,
    companyLookups: companies.length,
    geocodeLookups: geocodes.length,
    garageLoginTokens: loginTokens.length,
    garageSessions: sessions.length,
    adminSessions: admins.length,
    garageProofs: await purgeGarageProofs(),
  };
}

async function requestIds(where: ReturnType<typeof and>, limit: number): Promise<string[]> {
  const rows = await getDb().select({ id: requests.id }).from(requests).where(where).limit(limit);
  return rows.map((row) => row.id);
}

/**
 * Supprime des demandes : leurs fichiers (photos, messages vocaux) d'abord, puis les lignes. Client, pannes, analyses,
 * destinataires, devis, rendez-vous et historique des notifications suivent les clés étrangères.
 */
export async function deleteRequests(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = getDb();
  const media = await db
    .select({ id: requestMedia.id, storageKey: requestMedia.storageKey })
    .from(requestMedia)
    .where(inArray(requestMedia.requestId, [...ids]));
  await deleteMedia(media);
  await db.delete(requests).where(inArray(requests.id, [...ids]));
}

/** Fichier stocké puis ligne (suppression idempotente : relancée sans erreur si le fichier n'existe plus). */
async function deleteMedia(media: readonly { id: string; storageKey: string }[]): Promise<number> {
  if (media.length === 0) return 0;
  const storage = await getStorage();
  for (const { storageKey } of media) await storage.delete(storageKey);
  await getDb()
    .delete(requestMedia)
    .where(inArray(requestMedia.id, media.map((item) => item.id)));
  return media.length;
}
