import { formatIssues, publicEnvSchema, serverEnvSchema, type ServerEnv } from "./env-schema";

/**
 * Variables d'environnement validées par Zod (schémas dans env-schema.ts).
 * - Publiques (NEXT_PUBLIC_*) : validées au chargement du module, donc dès le build.
 * - Serveur : validées au démarrage du serveur (instrumentation.ts) et au premier accès.
 */

// Next.js n'injecte les variables publiques que si elles sont lues explicitement.
const publicResult = publicEnvSchema.safeParse({
  NEXT_PUBLIC_DEFAULT_LOCALE: process.env.NEXT_PUBLIC_DEFAULT_LOCALE,
});
if (!publicResult.success) {
  throw new Error(`Variables d'environnement publiques invalides — ${formatIssues(publicResult.error)}`);
}
export const publicEnv = publicResult.data;

let serverEnv: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  if (!serverEnv) {
    const result = serverEnvSchema.safeParse(process.env);
    if (!result.success) {
      throw new Error(`Variables d'environnement serveur invalides — ${formatIssues(result.error)}`);
    }
    serverEnv = result.data;
  }
  return serverEnv;
}
