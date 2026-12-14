import { NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { contentSecurityPolicy, CSP_HEADER, generateNonce, OWN_POLICY_PATH } from "./lib/security/headers";

// Détection de la langue du navigateur (Accept-Language) puis cookie : modifiable par l'utilisateur.
const handleLocale = createMiddleware(routing);

/**
 * Langue (next-intl) et Content-Security-Policy des pages : nonce propre à chaque requête, transmis au rendu par
 * l'en-tête de la requête (Next.js l'applique à ses scripts et styles) et renvoyé au navigateur.
 */
export default function proxy(request: NextRequest) {
  if (OWN_POLICY_PATH.test(request.nextUrl.pathname)) return handleLocale(request);
  const policy = contentSecurityPolicy(generateNonce(), { dev: process.env.NODE_ENV === "development" });
  const headers = new Headers(request.headers);
  headers.set(CSP_HEADER, policy);
  const response = handleLocale(new NextRequest(request.url, { headers, method: request.method }));
  response.headers.set(CSP_HEADER, policy);
  return response;
}

export const config = {
  matcher: "/((?!api|trpc|_next|_vercel|.*\\..*).*)",
};
