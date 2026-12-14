/**
 * Taille maximale d'une requête d'action serveur (photos + message vocal + texte), limite technique du transport.
 * Les limites métier sont en configuration (media.photos_max × media.photo_max_bytes + media.voice_max_bytes) et
 * doivent rester en dessous (vérifié par tests/unit/media.test.ts sur les valeurs du seed). Les photos sont réduites
 * dans le navigateur avant l'envoi, ce qui garde les requêtes bien en dessous.
 */
// hardcode-ok: limite technique du transport (format attendu par Next.js), pas une valeur métier
export const SERVER_ACTION_BODY_LIMIT = "5mb";
// hardcode-ok: même limite en octets (5 × 1024 × 1024)
export const SERVER_ACTION_BODY_LIMIT_BYTES = 5242880;
