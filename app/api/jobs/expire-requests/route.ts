import { timingSafeEqual } from "node:crypto";
import { getServerEnv } from "@/lib/env";
import { expireAndNotify } from "@/lib/requests/journey-service";

/**
 * F4 — tâche planifiée : expiration des demandes sans réponse après request.expiry_hours, automobiliste prévenu.
 * Appelée par le planificateur de l'hébergeur (ex. toutes les heures) avec « Authorization: Bearer CRON_SECRET ».
 * Les demandes sont aussi expirées à l'ouverture de leur lien de suivi.
 */
export async function POST(request: Request): Promise<Response> {
  const secret = getServerEnv().CRON_SECRET;
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  // hardcode-ok: codes HTTP
  if (!secret) return new Response(null, { status: 404 });
  const ok = given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  // hardcode-ok: codes HTTP
  if (!ok) return new Response(null, { status: 401 });
  return Response.json({ expired: await expireAndNotify() });
}
