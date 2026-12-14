import { rejectUnauthorizedJob } from "@/lib/jobs/auth";
import { expireAndNotify } from "@/lib/requests/journey-service";

/**
 * F4 — tâche planifiée : expiration des demandes sans réponse après request.expiry_hours, automobiliste prévenu.
 * Appelée par le planificateur de l'hébergeur (ex. toutes les heures) avec « Authorization: Bearer CRON_SECRET ».
 * Les demandes sont aussi expirées à l'ouverture de leur lien de suivi.
 */
export async function POST(request: Request): Promise<Response> {
  return rejectUnauthorizedJob(request) ?? Response.json({ expired: await expireAndNotify() });
}
