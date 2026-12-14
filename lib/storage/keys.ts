import { randomUUID } from "node:crypto";

export type MediaKind = "photo" | "audio";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Clé d'un fichier : requests/<identifiant de la demande>/<photo|audio>/<uuid>.
 * Aucune donnée personnelle ni nom de fichier d'origine ; la purge d'une demande supprime le préfixe entier.
 */
export function mediaKey(requestId: string, kind: MediaKind, id: string = randomUUID()): string {
  if (!UUID.test(id)) throw new Error("identifiant de fichier invalide");
  return `${requestPrefix(requestId)}${kind}/${id.toLowerCase()}`;
}

export function requestPrefix(requestId: string): string {
  if (!UUID.test(requestId)) throw new Error("identifiant de demande invalide");
  return `requests/${requestId.toLowerCase()}/`;
}
