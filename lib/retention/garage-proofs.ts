import { and, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { garageDocuments, garages } from "@/lib/db/schema";
import { getStorage } from "@/lib/storage/provider";

/**
 * §9, F9 — conservation des justificatifs des garages (Kbis, avis de situation INSEE).
 *
 * Un justificatif ne sert qu'à la vérification manuelle : il est supprimé (fichier stocké, puis ligne en base)
 * `retention.garage_proof_days_after_review` jours après la décision. La décision elle-même reste : statut,
 * date (reviewed_at), auteur et motif d'un refus sont conservés dans `garages`.
 * Un justificatif dont le garage a été supprimé (garage_id nul) est supprimé au premier passage.
 */
export async function purgeGarageProofs(): Promise<number> {
  const config = getConfig();
  const [days, batchSize] = await Promise.all([
    config.getSetting("retention.garage_proof_days_after_review"),
    config.getSetting("retention.purge_batch_size"),
  ]);
  const db = getDb();
  const expired = await db
    .select({ id: garageDocuments.id, storageKey: garageDocuments.storageKey })
    .from(garageDocuments)
    .leftJoin(garages, eq(garages.id, garageDocuments.garageId))
    .where(
      or(
        isNull(garageDocuments.garageId),
        and(ne(garages.status, "pending_review"), lt(garages.reviewedAt, sql`now() - make_interval(days => ${days})`)),
      ),
    )
    .limit(batchSize);
  return deleteDocuments(expired);
}

/**
 * Supprime un garage et ses justificatifs stockés. Les fichiers sont supprimés d'abord : en cas d'échec du stockage,
 * rien n'est supprimé en base et l'opération peut être relancée. Les autres données du garage suivent les clés
 * étrangères : sessions, horaires, prestations, destinataires, devis et rendez-vous du garage sont supprimés ; une
 * demande qui l'avait choisi depuis sa page publique est conservée sans ce choix.
 */
export async function deleteGarage(garageId: number): Promise<boolean> {
  const db = getDb();
  const documents = await db
    .select({ id: garageDocuments.id, storageKey: garageDocuments.storageKey })
    .from(garageDocuments)
    .where(eq(garageDocuments.garageId, garageId));
  await deleteDocuments(documents);
  const deleted = await db.delete(garages).where(eq(garages.id, garageId)).returning({ id: garages.id });
  return deleted.length > 0;
}

/** Fichier stocké puis ligne : une ligne n'est jamais supprimée avant son fichier (suppression idempotente). */
async function deleteDocuments(documents: readonly { id: string; storageKey: string }[]): Promise<number> {
  if (documents.length === 0) return 0;
  const storage = await getStorage();
  for (const { storageKey } of documents) await storage.delete(storageKey);
  await getDb()
    .delete(garageDocuments)
    .where(inArray(garageDocuments.id, documents.map((document) => document.id)));
  return documents.length;
}
