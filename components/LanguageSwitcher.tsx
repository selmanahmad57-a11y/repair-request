"use client";

import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";

export interface LanguageOption {
  code: string;
  label: string;
}

interface Props {
  languages: LanguageOption[];
  label: string;
}

/**
 * Liens vers la même page dans chaque langue active, paramètres de l'URL compris (ex. véhicule choisi, recherche) :
 * changer de langue ne fait rien perdre. Chaque libellé est dans sa propre langue.
 */
export function LanguageSwitcher(props: Props) {
  // useSearchParams exige une frontière Suspense : avant son rendu, les liens sans paramètres.
  return (
    <Suspense fallback={<Links {...props} query={{}} />}>
      <LinksWithQuery {...props} />
    </Suspense>
  );
}

function LinksWithQuery(props: Props) {
  const searchParams = useSearchParams();
  return <Links {...props} query={Object.fromEntries(searchParams)} />;
}

function Links({ languages, label, query }: Props & { query: Record<string, string> }) {
  const pathname = usePathname();
  const current = useLocale();

  return (
    <nav aria-label={label}>
      <ul className="language-switcher">
        {languages.map(({ code, label: name }) => (
          <li key={code}>
            <Link
              href={{ pathname, query }}
              locale={code as Locale}
              lang={code}
              hrefLang={code}
              aria-current={code === current ? "true" : undefined}
              className="language-switcher__link"
            >
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
