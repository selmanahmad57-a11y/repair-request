import type { ObjectStorage, StoredObject } from "../types";

// hardcode-ok: millisecondes par seconde
const MS_PER_SECOND = 1000;

/**
 * Adaptateur factice, pour les tests : objets gardés en mémoire, liens « memory:// » avec leur date d'expiration.
 * Copie les octets à l'écriture et à la lecture, comme un vrai stockage.
 */
export function createMemoryStorage(options: { now?: () => number } = {}): ObjectStorage & { keys(): string[] } {
  const objects = new Map<string, StoredObject>();
  const now = options.now ?? Date.now;
  return {
    async put(key, body, contentType) {
      objects.set(key, { body: body.slice(), contentType });
    },
    async get(key) {
      const object = objects.get(key);
      return object ? { body: object.body.slice(), contentType: object.contentType } : null;
    },
    async delete(key) {
      objects.delete(key);
    },
    async signedUrl(key, { expiresInSeconds }) {
      if (!objects.has(key)) throw new Error("objet introuvable");
      const expires = Math.floor(now() / MS_PER_SECOND) + expiresInSeconds;
      return `memory://${key}?${new URLSearchParams({ expires: String(expires) })}`;
    },
    keys: () => [...objects.keys()].sort(),
  };
}
