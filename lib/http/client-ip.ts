/**
 * Adresse IP du client, pour la limite de création de demandes.
 * Hypothèse d'hébergement : le proxy de l'hébergeur (ex. Vercel) écrase X-Forwarded-For avec l'IP réelle ;
 * on lit donc la première adresse. Derrière un autre proxy, vérifier qu'il en fait autant.
 * Jamais loggée, jamais stockée en clair (voir lib/rate-limit).
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}
