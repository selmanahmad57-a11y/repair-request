"use client";

import { useLocale } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";

export interface LanguageOption {
  code: string;
  label: string;
}

/** Liens vers la même page dans chaque langue active. Chaque libellé est dans sa propre langue. */
export function LanguageSwitcher({ languages, label }: { languages: LanguageOption[]; label: string }) {
  const pathname = usePathname();
  const current = useLocale();

  return (
    <nav aria-label={label}>
      <ul className="language-switcher">
        {languages.map(({ code, label: name }) => (
          <li key={code}>
            <Link
              href={pathname}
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
