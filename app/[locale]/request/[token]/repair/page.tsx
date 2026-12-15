import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { IssuePicker } from "@/components/request/IssuePicker";
import { SafetyAlerts } from "@/components/safety/SafetyAlerts";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { filterCatalog } from "@/lib/catalog/applicability";
import { frequentEntries, pickerThemes } from "@/lib/catalog/picker";
import { loadCatalog } from "@/lib/catalog/repository";
import { recordSearchMiss, searchCatalog } from "@/lib/catalog/search";
import { getConfig } from "@/lib/config";
import { getServerEnv } from "@/lib/env";
import { clientIp } from "@/lib/http/client-ip";
import { saveIssuesAction } from "@/app/[locale]/request/journey-actions";
import { getRequestSummaryByToken } from "@/lib/requests/repository";
import { listRequestItems } from "@/lib/requests/journey-repository";
import { isAcceptableToken } from "@/lib/requests/token";
import { safetyTopics } from "@/lib/safety/alerts";

export async function generateMetadata({ params }: PageProps<"/[locale]/request/[token]/repair">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Repair" });
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/**
 * F2, F4 étape 1 — choix des pannes dans le catalogue filtré selon le véhicule (énergie) : recherche qui filtre en
 * direct, symptômes fréquents (paramètre catalog.frequent_symptoms), thèmes repliés (systèmes du catalogue), sélection
 * en étiquettes retirables ; lien vers la description libre toujours visible. Une recherche validée sans résultat est
 * enregistrée (search_misses) pour enrichir le catalogue.
 * Sans JavaScript : formulaire GET et thèmes repliables natifs (<details>), utilisables au clavier.
 */
export default async function RepairPage({ params, searchParams }: PageProps<"/[locale]/request/[token]/repair">) {
  const { locale, token } = await params;
  const { q: rawQuery, error: rawError } = await searchParams;
  const error = rawError === "required" || rawError === "tooMany" ? rawError : null;
  const query = typeof rawQuery === "string" ? rawQuery.trim() : "";
  setRequestLocale(locale as Locale);
  if (!isAcceptableToken(token)) notFound();
  const request = await getRequestSummaryByToken(token);
  if (!request) notFound();

  const t = await getTranslations("Repair");
  const tv = await getTranslations("Vehicle");
  const config = getConfig();
  const [selected, maxIssues, catalog, minQueryLength, safetyAlerts, frequentKeys, frequentMax, probableShown] = await Promise.all([
    listRequestItems(request.id),
    config.getSetting("request.max_issues"),
    loadCatalog(locale),
    config.getSetting("search.min_query_length"),
    config.getSetting("safety.alerts"),
    config.getSetting("catalog.frequent_symptoms"),
    config.getSetting("catalog.frequent_symptoms_max"),
    config.getSetting("catalog.probable_items_shown"),
  ]);
  const systems = filterCatalog(catalog, request.energy);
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
  const themes = pickerThemes(systems, probableShown);
  // Alertes « ne roulez pas si… » de chaque thème (symptômes et pièces), affichées en tête du thème ouvert.
  const safety = Object.fromEntries(
    systems.map((system) => [
      system.key,
      <SafetyAlerts
        key={system.key}
        topics={safetyTopics(
          [...system.symptoms.map((symptom) => `symptom:${symptom.key}`), ...system.items.map((item) => `item:${item.key}`)].map((key) => ({ key, systemKey: system.key })),
          safetyAlerts,
        )}
      />,
    ]),
  );
  const vehicle = [request.makeName, request.modelName, request.generationName, tv(`energies.${request.energy}`)]
    .filter((part): part is string => Boolean(part))
    .join(" ");

  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro", { vehicle })}</p>
      <p>
        <Link href={`/request/${token}`}>{t("backToRequest")}</Link>
      </p>

      <IssuePicker
        key={query}
        token={token}
        locale={locale}
        energy={request.energy}
        themes={themes}
        frequent={frequentEntries(themes, frequentKeys, frequentMax)}
        safety={safety}
        initialSelected={selected}
        max={maxIssues}
        draft={request.status === "draft"}
        action={saveIssuesAction}
        error={error}
        initialQuery={query}
        initialResults={outcome && !outcome.tooShort ? outcome.results : null}
        probableShown={probableShown}
        minQueryLength={minQueryLength}
      />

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
