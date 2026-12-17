import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/locales.generated";
import { listDataSources } from "@/lib/vehicles/repository";

export async function generateMetadata({ params }: PageProps<"/[locale]/sources">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Sources" });
  return { title: t("title") };
}

/** F1 — sources des données véhicules et leurs licences (lien dans le pied de page de chaque page). */
export default async function SourcesPage({ params }: PageProps<"/[locale]/sources">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const [t, format, sources] = await Promise.all([getTranslations("Sources"), getFormatter(), listDataSources()]);

  return (
    <article className="privacy" aria-labelledby="sources-title">
      <h1 id="sources-title">{t("title")}</h1>
      <p className="lead">{t("intro")}</p>
      <ul className="sources" data-testid="data-sources">
        {sources.map((source) => (
          <li key={source.key}>
            <a href={source.url}>{source.name}</a>
            <a href={source.licenseUrl} className="sources__license">
              {source.sourceUpdatedAt
                ? t("sourceUpdated", { license: source.license, date: format.dateTime(source.sourceUpdatedAt, { dateStyle: "long" }) })
                : t("sourceLicense", { license: source.license })}
            </a>
          </li>
        ))}
      </ul>
    </article>
  );
}
