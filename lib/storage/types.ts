/**
 * Stockage objet des photos et messages vocaux (compatible S3, hébergé en UE ; cahier des charges §6).
 * Un adaptateur par fournisseur ; aucun appel direct à un fournisseur ailleurs dans le code.
 * Les clés ne contiennent aucune donnée personnelle (voir keys.ts).
 */
export interface StoredObject {
  body: Uint8Array;
  contentType: string;
}

export interface ObjectStorage {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** null si l'objet n'existe pas. */
  get(key: string): Promise<StoredObject | null>;
  /** Sans erreur si l'objet n'existe pas (suppression idempotente, pour la purge). */
  delete(key: string): Promise<void>;
  /** Lien de lecture temporaire (garage destinataire qui affiche une photo). */
  signedUrl(key: string, options: { expiresInSeconds: number }): Promise<string>;
}
