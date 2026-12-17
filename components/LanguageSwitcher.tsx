"use client";

import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, type KeyboardEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { Link, usePathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";

export interface LanguageOption {
  code: string;
  label: string;
}

interface Props {
  languages: LanguageOption[];
  /** Nom de la navigation (« Choix de la langue »). */
  label: string;
  /** Nom du bouton, qui contient la langue affichée (« Langue : Français »). */
  buttonLabel: string;
}

/**
 * Menu des langues de l'en-tête : bouton (globe et langue actuelle) qui déplie la liste des langues actives, chacune
 * écrite dans sa propre langue. Liens vers la même page, paramètres de l'URL compris : changer de langue ne fait rien
 * perdre. Bâti sur <details> : utilisable sans JavaScript, au clavier (Entrée ou Espace) et au toucher ; avec
 * JavaScript, Échap le referme (retour sur le bouton), comme un clic ou le focus en dehors.
 */
export function LanguageSwitcher(props: Props) {
  // useSearchParams exige une frontière Suspense : avant son rendu, les liens sans paramètres.
  return (
    <Suspense fallback={<Menu {...props} query={{}} />}>
      <MenuWithQuery {...props} />
    </Suspense>
  );
}

function MenuWithQuery(props: Props) {
  const searchParams = useSearchParams();
  return <Menu {...props} query={Object.fromEntries(searchParams)} />;
}

function Menu({ languages, label, buttonLabel, query }: Props & { query: Record<string, string> }) {
  const pathname = usePathname();
  const current = useLocale();
  const details = useRef<HTMLDetailsElement>(null);
  const currentName = languages.find((language) => language.code === current)?.label ?? current;

  const close = (focusButton: boolean) => {
    if (!details.current?.open) return;
    details.current.open = false;
    if (focusButton) details.current.querySelector("summary")?.focus();
  };

  useEffect(() => {
    const outside = (event: Event) => {
      if (details.current && !details.current.contains(event.target as Node)) close(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && details.current?.open) {
      event.preventDefault();
      close(true);
    }
  };

  return (
    <nav aria-label={label} className="language-menu-nav">
      <details className="language-menu" ref={details} onKeyDown={onKeyDown}>
        <summary className="language-menu__button" aria-label={buttonLabel} data-testid="language-menu">
          <Icon name="globe" />
          <span lang={current}>{currentName}</span>
          <Icon name="caret" className="language-menu__caret" />
        </summary>
        <ul className="language-menu__list">
          {languages.map(({ code, label: name }) => (
            <li key={code}>
              <Link
                href={{ pathname, query }}
                locale={code as Locale}
                lang={code}
                hrefLang={code}
                aria-current={code === current ? "true" : undefined}
                className="language-menu__link"
                onClick={() => close(false)}
              >
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </nav>
  );
}
