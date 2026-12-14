import { timingSafeEqual } from "node:crypto";
import { getServerEnv } from "@/lib/env";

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
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const ok = given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  return ok ? null : new Response(null, { status: UNAUTHORIZED });
}
