// hardcode-ok: code HTTP « trop de requêtes »
const HTTP_TOO_MANY_REQUESTS = 429;
// hardcode-ok: code HTTP, début des erreurs serveur
const HTTP_SERVER_ERROR = 500;

/** Limite de débit ou panne du fournisseur : l'envoi peut être retenté plus tard. */
export function isRetryableStatus(status: number): boolean {
  return status === HTTP_TOO_MANY_REQUESTS || status >= HTTP_SERVER_ERROR;
}
