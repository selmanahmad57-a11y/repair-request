import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LanguageSwitcher, type LanguageOption } from "@/components/LanguageSwitcher";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { getConfig } from "@/lib/config";
import "../globals.css";

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Metadata" });
  return { title: t("title"), description: t("description") };
}

/**
 * Nom de chaque langue dans cette même langue (« Français », « العربية »…), fourni par Intl, avec une majuscule
 * initiale comme dans un menu (Intl donne « français », « português »).
 */
function autonym(code: string): string {
  const name = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
  return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const config = getConfig();
  const language = await config.getActiveLanguage(locale);
  if (!language) notFound();

  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "Layout" });
  const options: LanguageOption[] = (await config.getActiveLanguages())
    .filter((active) => hasLocale(routing.locales, active.code))
    .map((active) => ({ code: active.code, label: autonym(active.code) }));

  return (
    <html lang={locale} dir={language.direction}>
      <body>
        <NextIntlClientProvider>
          <a className="skip-link" href="#main">
            {t("skipToContent")}
          </a>
          <header className="site-header">
            <div className="container site-header__inner">
              <span className="brand">{t("brand")}</span>
              <LanguageSwitcher languages={options} label={t("languageNav")} buttonLabel={t("languageButton", { language: autonym(locale) })} />
            </div>
          </header>
          <main id="main" tabIndex={-1} className="container">
            {children}
          </main>
          <footer className="site-footer">
            <div className="container site-footer__inner">
              <p>{t("disclaimer")}</p>
              <ul className="legal-links legal-links--inline">
                <li>
                  <Link href="/terms">{t("terms")}</Link>
                </li>
                <li>
                  <Link href="/privacy">{t("privacy")}</Link>
                </li>
                <li>
                  <Link href="/sources">{t("sources")}</Link>
                </li>
              </ul>
            </div>
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
