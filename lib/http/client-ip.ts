/**
 * Adresse IP du client, pour la limite de création de demandes.
 * L'en-tête lu est paramétré par CLIENT_IP_HEADER (variable d'environnement) : il doit être écrasé par
 * l'hébergeur ou son proxy, sinon un client pourrait choisir sa propre adresse (voir cahier des charges, §12).
 * Si l'en-tête contient une liste (« client, proxy1, proxy2 »), la première adresse est retenue.
 * Jamais loggée, jamais stockée en clair (voir lib/rate-limit).
 */
export function clientIp(headers: Headers, headerName: string): string {
  return headers.get(headerName)?.split(",")[0]?.trim() || "unknown";
}
