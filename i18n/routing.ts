import { defineRouting } from "next-intl/routing";
import { publicEnv } from "@/lib/env";
import { locales } from "./locales.generated";

// Les langues routables viennent des fichiers /messages ; leur activation et leur sens
// d'écriture viennent de la table `languages` (voir app/[locale]/layout.tsx).
export const routing = defineRouting({
  locales,
  defaultLocale: publicEnv.NEXT_PUBLIC_DEFAULT_LOCALE,
  localePrefix: "always",
});
