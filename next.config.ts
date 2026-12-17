import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { SERVER_ACTION_BODY_LIMIT } from "./lib/media/transport";
import { API_CONTENT_SECURITY_POLICY, CSP_HEADER, SECURITY_HEADERS } from "./lib/security/headers";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Dossier de compilation : `.next` sauf pour le serveur de développement des tests e2e (pnpm test:e2e:dev), qui
  // peut ainsi tourner à côté du serveur de développement du poste (Next.js n'en autorise qu'un par dossier).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Projet de conditions d'utilisation lu à l'exécution par /[locale]/terms (lib/legal/draft.ts).
  outputFileTracingIncludes: { "/[locale]/terms": ["./docs/juriste/conditions-utilisation-projet.md"] },
  // F3 — photos et message vocal envoyés par action serveur (1 Mo par défaut) : voir lib/media/transport.ts.
  experimental: { serverActions: { bodySizeLimit: SERVER_ACTION_BODY_LIMIT } },
  // Pages de demande : l'URL contient le jeton d'accès. Jamais indexées, jamais transmises en Referer,
  // jamais mises en cache partagé.
  async headers() {
    return [
      // §9 — durcissement de toutes les réponses ; la CSP des pages (avec nonce) est posée par proxy.ts.
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/api/:path*", headers: [{ key: CSP_HEADER, value: API_CONTENT_SECURITY_POLICY }] },
      {
        source: "/:locale/request/:token*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        // Espace garage (F8) : inscription, connexion (le lien porte un jeton), tableau de bord.
        source: "/:locale/garage/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        // Administration (F9) : jamais indexée, jamais mise en cache, jamais transmise en Referer.
        source: "/:locale/admin/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
