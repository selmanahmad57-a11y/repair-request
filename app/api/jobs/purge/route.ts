import { rejectUnauthorizedJob } from "@/lib/jobs/auth";
import { runPurge } from "@/lib/retention/purge";

/**
 * §9 — tâche planifiée de purge selon les durées de conservation (paramètres retention.* et durées des caches) :
 * fichiers des demandes expirées, brouillons abandonnés, demandes non abouties, plaques après le rendez-vous,
 * recherches sans résultat, caches du registre et du géocodage, liens de connexion et sessions expirés, justificatifs
 * des garages. Appelée par le planificateur (ex. une fois par jour) avec « Authorization: Bearer CRON_SECRET ».
 * Réponse : nombre d'éléments supprimés par sorte (aucune donnée personnelle).
 */
export async function POST(request: Request): Promise<Response> {
  return rejectUnauthorizedJob(request) ?? Response.json(await runPurge());
}

// Certains planificateurs n'appellent qu'en GET (même en-tête d'autorisation) : même traitement.
export { POST as GET };
