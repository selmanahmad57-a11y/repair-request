import type { Locale } from "@/i18n/locales.generated";
import type messages from "@/messages/fr.json";

// Typage des clés de traduction : le français sert de référence (parité vérifiée par i18n:check).
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}
