import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { SERVER_ACTION_BODY_LIMIT } from "./lib/media/transport";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // F3 — photos et message vocal envoyés par action serveur (1 Mo par défaut) : voir lib/media/transport.ts.
  experimental: { serverActions: { bodySizeLimit: SERVER_ACTION_BODY_LIMIT } },
  // Pages de demande : l'URL contient le jeton d'accès. Jamais indexées, jamais transmises en Referer,
  // jamais mises en cache partagé.
  async headers() {
    return [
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
