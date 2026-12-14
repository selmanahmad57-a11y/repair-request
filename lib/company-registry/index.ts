import { and, eq, gt, sql } from "drizzle-orm";
import { getConfig, type Config } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { companyLookups } from "@/lib/db/schema";
import { getIntegrationEnv } from "@/lib/env";
import { createFrenchRegistry } from "./adapters/fr-recherche-entreprises";
import type { CompanyRecord, CompanyRegistry, RegistryLookup } from "./types";

export type { CompanyRecord, RegistryLookup } from "./types";

/** Registre des entreprises du pays, ou null si aucun n'est branché (seule la France l'est). */
async function registryFor(countryCode: string, config: Config): Promise<CompanyRegistry | null> {
  if (countryCode !== "FR") return null;
  const env = getIntegrationEnv();
  return createFrenchRegistry({
    baseUrl: env.COMPANY_REGISTRY_FR_URL,
    userAgent: env.COMPANY_REGISTRY_USER_AGENT,
    timeoutMs: await config.getSetting("garage.registry_timeout_ms"),
  });
}

/**
 * Réponse en cache encore valable (garage.registry_cache_hours), ou null. `config` : instance de la requête en cours
 * (dans une action serveur, le cache par requête de React ne s'applique pas : chaque getConfig() relit la base).
 */
export async function cachedLookup(countryCode: string, registryId: string, config: Config = getConfig()): Promise<RegistryLookup | null> {
  const hours = await config.getSetting("garage.registry_cache_hours");
  const [row] = await getDb()
    .select({ record: companyLookups.record })
    .from(companyLookups)
    .where(
      and(
        eq(companyLookups.countryCode, countryCode),
        eq(companyLookups.registryId, registryId),
        gt(companyLookups.fetchedAt, sql`now() - make_interval(hours => ${hours})`),
      ),
    )
    .limit(1);
  if (!row) return null;
  return row.record ? { status: "found", record: row.record as CompanyRecord } : { status: "not_found" };
}

/**
 * Recherche d'un établissement : cache d'abord, registre ensuite. Les réponses « trouvé » et « introuvable » sont mises
 * en cache ; « indisponible » ne l'est pas (on réessaiera).
 */
export async function lookupCompany(countryCode: string, registryId: string, config: Config = getConfig()): Promise<RegistryLookup> {
  const cached = await cachedLookup(countryCode, registryId, config);
  if (cached) return cached;
  const registry = await registryFor(countryCode, config);
  if (!registry) return { status: "unavailable" };
  const result = await registry.lookup(registryId);
  if (result.status !== "unavailable") {
    const record = result.status === "found" ? result.record : null;
    await getDb()
      .insert(companyLookups)
      .values({ countryCode, registryId, record })
      .onConflictDoUpdate({
        target: [companyLookups.countryCode, companyLookups.registryId],
        set: { record, fetchedAt: sql`now()` },
      });
  }
  return result;
}
