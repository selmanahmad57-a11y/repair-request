import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { garageDocuments, garages } from "@/lib/db/schema";
import { cleanPhoto, type PhotoOptions } from "@/lib/media/photo";
import { getStorage } from "@/lib/storage/provider";
import { checkProof, type ProofError } from "./proof-check";

export { checkProof, type ProofError } from "./proof-check";

/*
 * F9 — justificatif d'un garage à vérifier (Kbis ou avis de situation INSEE). Type réel lu dans le contenu : PDF
 * conservé tel quel ; photo (JPEG, PNG) réencodée sans aucune métadonnée (lieu, appareil), comme les photos F3.
 */

/** Clé du justificatif : garages/<id>/proof/<uuid>, sans nom de fichier d'origine. */
export const proofKey = (garageId: number, id: string) => `garages/${garageId}/proof/${id}`;

/** Enregistre le justificatif (stockage objet puis ligne en base). Renvoie une erreur si le fichier est refusé. */
export async function saveProof(garageId: number, bytes: Uint8Array, options: { maxBytes: number; photo: PhotoOptions }): Promise<ProofError | null> {
  const check = checkProof(bytes, options.maxBytes);
  if (!check.ok) return check.error;
  let body = bytes;
  let contentType = "application/pdf";
  if (check.kind === "image") {
    const clean = await cleanPhoto(bytes, options.photo);
    if (!clean) return "unsupported";
    body = clean.data;
    contentType = clean.contentType;
  }
  const id = randomUUID();
  const storageKey = proofKey(garageId, id);
  const storage = await getStorage();
  await storage.put(storageKey, body, contentType);
  try {
    await getDb().insert(garageDocuments).values({ id, garageId, storageKey, contentType, byteSize: body.byteLength });
  } catch (error) {
    // Sans ligne en base, la purge ne retrouverait jamais ce fichier : il est supprimé aussitôt.
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }
  return null;
}

/** Justificatifs d'un garage, du plus récent au plus ancien. */
export async function listProofs(garageId: number) {
  return getDb()
    .select({ id: garageDocuments.id, contentType: garageDocuments.contentType, byteSize: garageDocuments.byteSize, createdAt: garageDocuments.createdAt })
    .from(garageDocuments)
    .where(eq(garageDocuments.garageId, garageId))
    .orderBy(desc(garageDocuments.createdAt));
}

export async function getProof(garageId: number, id: string) {
  const [row] = await getDb()
    .select({ storageKey: garageDocuments.storageKey, contentType: garageDocuments.contentType })
    .from(garageDocuments)
    .where(and(eq(garageDocuments.garageId, garageId), eq(garageDocuments.id, id)))
    .limit(1);
  return row ?? null;
}

/** Un garage à vérifier dont le justificatif est demandé peut en envoyer un. */
export async function proofExpected(garageId: number): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: garages.id })
    .from(garages)
    .where(and(eq(garages.id, garageId), eq(garages.status, "pending_review"), sql`${garages.proofRequestedAt} is not null`))
    .limit(1);
  return Boolean(row);
}
