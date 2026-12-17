/**
 * §9 — en-têtes de sécurité HTTP.
 *
 * - Pages : Content-Security-Policy stricte avec un nonce propre à chaque requête (proxy.ts). Next.js applique le nonce
 *   à ses propres scripts et styles ; aucun script ni style en ligne sans nonce, aucune origine externe.
 * - Toutes les réponses : en-têtes de durcissement (next.config.ts).
 * - Fichiers servis tels quels (justificatifs, photos) : leur route pose sa propre politique, plus stricte
 *   (bac à sable) ; le proxy ne la remplace pas.
 */

export const CSP_HEADER = "Content-Security-Policy";

/**
 * Politique des pages HTML. Production : stricte (nonce, aucun style ni script en ligne, aucun `eval`).
 * `dev` (serveur de développement uniquement, jamais `next start`) :
 * - scripts : `'unsafe-eval'`, dont React a besoin pour ses messages de débogage ;
 * - styles : `'unsafe-inline'` sans nonce (un nonce ferait ignorer `'unsafe-inline'`). Le serveur de développement
 *   injecte des balises <style> sans nonce (outils de développement de Next.js, mises à jour à chaud du CSS) : avec
 *   la politique de production, le navigateur les bloque et le badge de développement s'affiche sans style.
 */
export function contentSecurityPolicy(nonce: string, options: { dev: boolean }): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(options.dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", ...(options.dev ? ["'unsafe-inline'"] : [`'nonce-${nonce}'`])],
    // Photos choisies et QR code : aperçus locaux (blob:, data:).
    "img-src": ["'self'", "blob:", "data:"],
    // Message vocal : réécoute de l'enregistrement local (blob:).
    "media-src": ["'self'", "blob:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

/**
 * Fichier reçu d'un utilisateur et servi tel quel (photo, message vocal, justificatif PDF) : bac à sable, aucun script,
 * aucune ressource externe ; le visualiseur du navigateur peut seulement afficher le fichier.
 */
export const FILE_CONTENT_SECURITY_POLICY = "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'";

/** Politique des réponses non HTML (API, fichiers) : rien ne peut s'y exécuter ni s'y charger. */
export const API_CONTENT_SECURITY_POLICY = "default-src 'none'; frame-ancestors 'none'";

/** Nonce de 128 bits, aléatoire et propre à chaque requête (base64). */
export function generateNonce(): string {
  // hardcode-ok: taille du nonce (octets), technique
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

/**
 * Routes qui servent un fichier reçu (justificatif d'un garage, photo ou message vocal d'une demande) : elles posent
 * leur propre politique (sandbox), que la politique des pages ne doit pas remplacer.
 */
export const OWN_POLICY_PATH = /\/(?:admin\/garages\/\d+\/documents|garage\/requests\/[^/]+\/media|request\/[^/]+\/media)\/[^/]+$/;

/** Durcissement commun à toutes les réponses. */
export const SECURITY_HEADERS: { key: string; value: string }[] = [
  // HTTPS seulement, pendant un an (sous-domaines compris). Sans effet sur http://localhost.
  // hardcode-ok: durée HSTS recommandée (1 an, en secondes), technique
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Micro (message vocal) et position (lieu de la demande) : ce site seulement ; le reste est refusé.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(self), geolocation=(self), payment=(), usb=(), serial=(), bluetooth=(), browsing-topics=()",
  },
];
