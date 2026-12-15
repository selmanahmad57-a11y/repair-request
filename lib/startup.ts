import { getConfig } from "@/lib/config";
import { getIntegrationEnv, getServerEnv } from "@/lib/env";
import { PLATE_KEY_BYTES } from "@/lib/env-schema";
import { appEnvironment, ProductionConfigError, productionProblems } from "@/lib/production-guards";

/**
 * Vérifications du démarrage (instrumentation.ts). Hors production : variables validées, erreur levée telle quelle.
 * En production : garde-fous d'abord (messages qui nomment la variable à corriger), puis validation complète ; au
 * moindre problème, le processus s'arrête aussitôt au lieu d'attendre la première requête.
 */
export async function checkStartup(): Promise<void> {
  if (appEnvironment(process.env) !== "production") {
    getServerEnv();
    getIntegrationEnv();
    return;
  }
  try {
    let controller;
    let databaseError: unknown;
    try {
      controller = await getConfig().getSetting("legal.controller");
    } catch (error) {
      databaseError = error;
    }
    const problems = productionProblems({ env: process.env, controller, cronSecretMinLength: PLATE_KEY_BYTES });
    if (problems.length > 0) throw new ProductionConfigError(problems);
    if (databaseError) throw databaseError;
    getServerEnv();
    getIntegrationEnv();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
