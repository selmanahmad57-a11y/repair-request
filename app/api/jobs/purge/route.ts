import { rejectUnauthorizedJob } from "@/lib/jobs/auth";
import { purgeGarageProofs } from "@/lib/retention/garage-proofs";

/**
 * §9 — tâche planifiée de purge selon les durées de conservation (paramètres retention.*). Appelée par le planificateur
 * de l'hébergeur (ex. une fois par jour) avec « Authorization: Bearer CRON_SECRET ». Par passage, au plus
 * retention.purge_batch_size éléments de chaque sorte : le reste au passage suivant.
 * Aujourd'hui : justificatifs des garages ; les autres purges du §9 s'y ajoutent (S18).
 */
export async function POST(request: Request): Promise<Response> {
  return rejectUnauthorizedJob(request) ?? Response.json({ garageProofs: await purgeGarageProofs() });
}

// Certains planificateurs n'appellent qu'en GET (même en-tête d'autorisation) : même traitement.
export { POST as GET };
