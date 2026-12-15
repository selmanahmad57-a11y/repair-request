import type { ObjectStorage } from "../types";
import { amzDate, authorizationHeader, presignUrl, sha256Hex, type SigV4Credentials } from "./sigv4";

// hardcode-ok: durée maximale d'une URL présignée SigV4 (7 jours, limite du protocole S3)
const MAX_PRESIGN_SECONDS = 604800;
// hardcode-ok: code HTTP « introuvable »
const NOT_FOUND = 404;

export interface S3StorageOptions {
  /** Point d'accès S3 (sans le compartiment), ex. point d'accès de la branche Neon. */
  endpoint: string;
  region: string;
  bucket: string;
  credentials: SigV4Credentials;
  /**
   * Adressage par chemin (https://point-d-acces/compartiment/clé), l'équivalent de `forcePathStyle: true` du SDK AWS.
   * Seule valeur possible : Neon refuse l'adressage par sous-domaine (son certificat ne couvre qu'un niveau).
   */
  forcePathStyle: true;
  timeoutMs: number;
  fetch?: typeof fetch;
  now?: () => Date;
}

/**
 * Stockage objet compatible S3 — adresse « par chemin » (https://point-d-acces/compartiment/clé), seule acceptée par
 * le stockage objet de Neon ; signature SigV4. Opérations : PutObject, GetObject, DeleteObject, URL présignée (GET).
 * Les erreurs ne contiennent que l'opération et le code HTTP (jamais la clé ni le contenu).
 */
export function createS3Storage(options: S3StorageOptions): ObjectStorage {
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());
  const base = options.endpoint.replace(/\/+$/, "");
  const objectUrl = (key: string) => new URL(`${base}/${options.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`);
  const scope = () => ({ region: options.region, service: "s3", amzDate: amzDate(now()) });

  async function send(method: string, key: string, body?: Uint8Array, contentType?: string): Promise<Response> {
    const url = objectUrl(key);
    const s = scope();
    const payloadHash = sha256Hex(body ?? "");
    const headers: Record<string, string> = { "x-amz-content-sha256": payloadHash, "x-amz-date": s.amzDate };
    if (contentType) headers["content-type"] = contentType;
    headers.authorization = authorizationHeader({ method, url, headers, payloadHash }, options.credentials, s);
    return doFetch(url, { method, headers, body: body as BodyInit | undefined, signal: AbortSignal.timeout(options.timeoutMs) });
  }

  return {
    async put(key, body, contentType) {
      const response = await send("PUT", key, body, contentType);
      if (!response.ok) throw new Error(`stockage : écriture refusée (HTTP ${response.status})`);
    },
    async get(key) {
      const response = await send("GET", key);
      if (response.status === NOT_FOUND) return null;
      if (!response.ok) throw new Error(`stockage : lecture refusée (HTTP ${response.status})`);
      const contentType = response.headers.get("content-type") ?? "application/octet-stream";
      return { body: new Uint8Array(await response.arrayBuffer()), contentType };
    },
    async delete(key) {
      const response = await send("DELETE", key);
      if (!response.ok && response.status !== NOT_FOUND) throw new Error(`stockage : suppression refusée (HTTP ${response.status})`);
    },
    async signedUrl(key, { expiresInSeconds }) {
      if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 1 || expiresInSeconds > MAX_PRESIGN_SECONDS) {
        throw new Error("stockage : durée de lien invalide");
      }
      return presignUrl({ method: "GET", url: objectUrl(key), expiresInSeconds }, options.credentials, scope());
    },
  };
}
