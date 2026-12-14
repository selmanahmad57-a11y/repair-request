import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CatalogSearch } from "@/components/CatalogSearch";
import { SafetyAlerts } from "@/components/safety/SafetyAlerts";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { filterCatalog } from "@/lib/catalog/applicability";
import { loadCatalog } from "@/lib/catalog/repository";
import { recordSearchMiss, searchCatalog } from "@/lib/catalog/search";
import { getConfig } from "@/lib/config";
import { getServerEnv } from "@/lib/env";
import { clientIp } from "@/lib/http/client-ip";
import { getRequestSummaryByToken } from "@/lib/requests/repository";
import { isAcceptableToken } from "@/lib/requests/token";
import { safetyTopics } from "@/lib/safety/alerts";

export async function generateMetadata({ params }: PageProps<"/[locale]/request/[token]/repair">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Repair" });
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/**
 * F2 — Catalogue de pannes, filtré selon le véhicule de la demande (énergie).
 * Par symptôme (avec ses pièces probables) ou par pièce / prestation, groupés par système.
 * Recherche (fautes, accents, synonymes, symptômes), filtrée de la même façon ; une recherche validée sans résultat
 * est enregistrée (search_misses) pour enrichir le catalogue.
 * Sans JavaScript : formulaire GET et sections repliables natives (<details>), utilisables au clavier.
 */
export default async function RepairPage({ params, searchParams }: PageProps<"/[locale]/request/[token]/repair">) {
  const { locale, token } = await params;
  const rawQuery = (await searchParams).q;
  const query = typeof rawQuery === "string" ? rawQuery.trim() : "";
  setRequestLocale(locale as Locale);
  if (!isAcceptableToken(token)) notFound();
  const request = await getRequestSummaryByToken(token);
  if (!request) notFound();

  const t = await getTranslations("Repair");
  const tv = await getTranslations("Vehicle");
  const systems = filterCatalog(await loadCatalog(locale), request.energy);
  const minQueryLength = await getConfig().getSetting("search.min_query_length");
  const safetyAlerts = await getConfig().getSetting("safety.alerts");
  const outcome = query ? await searchCatalog(query, locale, request.energy) : null;
  if (outcome && !outcome.tooShort && outcome.results.length === 0) {
    await recordSearchMiss(
      query,
      {
        language: locale,
        makeId: request.makeId,
        modelId: request.modelId,
        generationId: request.generationId,
        energy: request.energy,
      },
      clientIp(await headers(), getServerEnv().CLIENT_IP_HEADER),
    );
  }
  const withSymptoms = systems.filter((system) => system.symptoms.length > 0);
  const vehicle = [request.makeName, request.modelName, request.generationName, tv(`energies.${request.energy}`)]
    .filter((part): part is string => Boolean(part))
    .join(" ");

  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro", { vehicle })}</p>
      <p>
        <Link href={`/request/${token}`} className="button button--secondary">
          {t("backToRequest")}
        </Link>
      </p>

      <CatalogSearch
        key={query}
        locale={locale}
        energy={request.energy}
        initialQuery={query}
        initialResults={outcome && !outcome.tooShort ? outcome.results : null}
        minQueryLength={minQueryLength}
      />

      <section aria-labelledby="by-symptom" className="catalog">
        <h2 id="by-symptom">{t("bySymptom")}</h2>
        <p className="field__hint">{t("bySymptomHint")}</p>
        {withSymptoms.map((system) => (
          <section key={system.key} aria-labelledby={`symptoms-${system.key}`} className="catalog__system">
            <h3 id={`symptoms-${system.key}`}>{system.label}</h3>
            <ul className="catalog__list" data-testid={`symptoms-${system.key}`}>
              {system.symptoms.map((symptom) => (
                <li key={symptom.key} data-key={symptom.key}>
                  <details className="catalog__entry">
                    <summary>{symptom.label}</summary>
                    <SafetyAlerts topics={safetyTopics([{ key: `symptom:${symptom.key}`, systemKey: system.key }], safetyAlerts)} />
                    <p className="catalog__probable-title">{t("probableItems")}</p>
                    <ul>
                      {symptom.probableItems.map((item) => (
                        <li key={item.key} data-key={item.key}>
                          {item.label}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>

      <section aria-labelledby="by-item" className="catalog">
        <h2 id="by-item">{t("byItem")}</h2>
        {systems.map((system) => (
          <details key={system.key} className="catalog__system catalog__entry" data-testid={`items-${system.key}`}>
            <summary>{t("systemCount", { system: system.label, count: system.items.length })}</summary>
            <SafetyAlerts
              topics={safetyTopics(
                system.items.map((item) => ({ key: `item:${item.key}`, systemKey: system.key })),
                safetyAlerts,
              )}
            />
            <ul className="catalog__list">
              {system.items.map((item) => (
                <li key={item.key} data-key={item.key}>
                  {item.label}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </section>

      <p className="field__hint">{t("filteredFor", { energy: tv(`energies.${request.energy}`) })}</p>

      <section aria-labelledby="describe-title" className="notice">
        <h2 id="describe-title">{t("describeTitle")}</h2>
        <p>{t("describeText")}</p>
        <Link href={`/request/${token}/describe`} className="button" data-testid="describe-link">
          {t("describeLink")}
        </Link>
      </section>
    </>
  );
}
