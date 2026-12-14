import { getConfig } from "@/lib/config";
import { getIntegrationEnv } from "@/lib/env";
import { createMemoryStorage } from "./adapters/memory";
import { createS3Storage } from "./adapters/s3";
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
 * Neon, compatible S3, dans la région du projet).
 */
export async function getStorage(): Promise<ObjectStorage> {
  const env = getIntegrationEnv();
  switch (env.STORAGE_ADAPTER) {
    case "memory":
      shared.__memoryStorage ??= createMemoryStorage();
      return shared.__memoryStorage;
    case "neon":
      return createS3Storage({
        endpoint: required(env.NEON_STORAGE_ENDPOINT),
        region: required(env.NEON_STORAGE_REGION),
        bucket: required(env.NEON_STORAGE_BUCKET),
        credentials: {
          accessKeyId: required(env.NEON_STORAGE_ACCESS_KEY_ID),
          secretAccessKey: required(env.NEON_STORAGE_SECRET_ACCESS_KEY),
        },
        timeoutMs: await getConfig().getSetting("media.storage_timeout_ms"),
      });
  }
}
