import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

// Détection de la langue du navigateur (Accept-Language) puis cookie : modifiable par l'utilisateur.
export default createMiddleware(routing);

export const config = {
  matcher: "/((?!api|trpc|_next|_vercel|.*\\..*).*)",
};
