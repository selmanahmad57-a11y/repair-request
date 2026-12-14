import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();

/**
 * Compare l'en-tête « Authorization » à « Bearer <secret> » en temps constant : les deux valeurs sont réduites à leur
 * empreinte SHA-256 (32 octets), puis comparées par timingSafeEqual. Ni la longueur ni le contenu du secret ne se
 * déduisent du temps de réponse, et un en-tête de longueur ou d'encodage quelconque ne provoque jamais d'erreur.
 */
export function isAuthorizedJob(authorization: string | null, secret: string): boolean {
  return timingSafeEqual(digest(authorization ?? ""), digest(`Bearer ${secret}`));
}
