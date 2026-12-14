import { getServerEnv } from "@/lib/env";
import { isAuthorizedJob } from "./secret";

// hardcode-ok: code HTTP « introuvable »
const NOT_FOUND = 404;
// hardcode-ok: code HTTP « non authentifié »
const UNAUTHORIZED = 401;

/**
 * Tâches planifiées (/api/jobs/*) : en-tête « Authorization: Bearer CRON_SECRET », comparé en temps constant.
 * Sans CRON_SECRET, les routes n'existent pas (404). Renvoie la réponse d'erreur, ou null si l'appel est autorisé.
 */
export function rejectUnauthorizedJob(request: Request): Response | null {
  const secret = getServerEnv().CRON_SECRET;
  if (!secret) return new Response(null, { status: NOT_FOUND });
  return isAuthorizedJob(request.headers.get("authorization"), secret) ? null : new Response(null, { status: UNAUTHORIZED });
}
