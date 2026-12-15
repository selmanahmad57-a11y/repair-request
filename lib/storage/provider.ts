import { getConfig } from "@/lib/config";
import { getIntegrationEnv } from "@/lib/env";
import { createMemoryStorage } from "./adapters/memory";
import { createS3Storage } from "./adapters/s3";
import { resolveNeonStorage } from "./neon-env";
import type { ObjectStorage } from "./types";

/** Stockage en mémoire partagé par tout le processus (développement, tests e2e) : perdu au redémarrage. */
const shared = globalThis as typeof globalThis & { __memoryStorage?: ObjectStorage };

/** Valeur obligatoire avec l'adaptateur choisi (déjà vérifiée par integrationEnvSchema). */
function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("configuration du stockage incomplète");
  return value;
}

/**
 * Stockage choisi par STORAGE_ADAPTER : « memory » par défaut (développement, tests) ou « neon » (stockage objet de
 * Neon, compatible S3, dans la région du projet ; variables NEON_STORAGE_* ou AWS_*, voir neon-env.ts).
 */
export async function getStorage(): Promise<ObjectStorage> {
  const env = getIntegrationEnv();
  switch (env.STORAGE_ADAPTER) {
    case "memory":
      shared.__memoryStorage ??= createMemoryStorage();
      return shared.__memoryStorage;
    case "neon": {
      // Valeurs déjà vérifiées par integrationEnvSchema (NEON_STORAGE_* d'abord, puis AWS_*).
      const { values } = resolveNeonStorage(env);
      const config = getConfig();
      const [bucket, timeoutMs] = await Promise.all([
        env.NEON_STORAGE_BUCKET ?? config.getSetting("media.storage_bucket"),
        config.getSetting("media.storage_timeout_ms"),
      ]);
      return createS3Storage({
        endpoint: required(values.endpoint),
        region: required(values.region),
        bucket,
        credentials: { accessKeyId: required(values.accessKeyId), secretAccessKey: required(values.secretAccessKey) },
        // Adressage par chemin (https://point-d-acces/compartiment/clé) : le seul accepté par Neon.
        forcePathStyle: true,
        timeoutMs,
      });
    }
  }
}
