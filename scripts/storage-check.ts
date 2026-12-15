/**
 * Vérifie le stockage objet configuré (STORAGE_ADAPTER, NEON_STORAGE_* ou AWS_* de `neon deploy`) : écriture, lecture, lien présigné lu
 * sans authentification, suppression, d'un petit fichier de test sous `healthcheck/`. À lancer après avoir
 * renseigné les clés de stockage, puis à chaque changement de clés.
 *
 * Usage : pnpm storage:check
 */
import { randomUUID } from "node:crypto";
import { config as loadEnv } from "dotenv";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const { getIntegrationEnv } = await import("@/lib/env");
const { getStorage } = await import("@/lib/storage/provider");

const env = getIntegrationEnv();
if (env.STORAGE_ADAPTER !== "neon") {
  console.error(`STORAGE_ADAPTER=${env.STORAGE_ADAPTER} : rien à vérifier (mettre « neon » ; variables NEON_STORAGE_* ou AWS_* de neon deploy).`);
  process.exit(1);
}
const storage = await getStorage();
const key = `healthcheck/${randomUUID()}.txt`;
const body = new TextEncoder().encode(`vérification ${new Date().toISOString()}`);
const step = async (label: string, run: () => Promise<boolean>) => {
  const ok = await run().catch((error: unknown) => {
    console.error(`✗ ${label} : ${error instanceof Error ? error.message : String(error)}`);
    return false;
  });
  if (!ok) process.exit(1);
  console.log(`✓ ${label}`);
};

// hardcode-ok: durée du lien de test (une minute)
const LINK_SECONDS = 60;
await step("écriture", async () => (await storage.put(key, body, "text/plain"), true));
await step("lecture", async () => Buffer.from((await storage.get(key))?.body ?? []).equals(Buffer.from(body)));
await step("lien présigné", async () => (await fetch(await storage.signedUrl(key, { expiresInSeconds: LINK_SECONDS }))).ok);
await step("suppression", async () => (await storage.delete(key), (await storage.get(key)) === null));
const { getConfig } = await import("@/lib/config");
const bucket = env.NEON_STORAGE_BUCKET ?? (await getConfig().getSetting("media.storage_bucket"));
console.log(`Stockage « ${bucket} » opérationnel.`);
