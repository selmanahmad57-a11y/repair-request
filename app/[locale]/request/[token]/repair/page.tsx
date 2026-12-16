import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Icon } from "@/components/icons/Icon";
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
import { recordRepairSearchMissAction } from "./actions";
import { JOURNEY_STEPS } from "@/lib/requests/journey";
import { getRequestSummaryByToken } from "@/lib/requests/repository";
import { listRequestItems } from "@/lib/requests/journey-repository";
import { isAcceptableToken } from "@/lib/requests/token";
import { safetyTopics } from "@/lib/safety/alerts";

export async function generateMetadata({ params }: PageProps<"/[locale]/request/[token]/repair">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Repair" });
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** Étapes affichées dans la barre de progression (l'envoi n'en est pas une). */
const STEPS = JOURNEY_STEPS.filter((step) => step !== "sent");

/**
 * F2, F4 étape 1 — choix des pannes dans le catalogue filtré selon le véhicule (énergie) : recherche en direct
 * (libellés, synonymes, thèmes ; mots vides ignorés), sélection en étiquettes retirables, « Les plus demandés »
 * (paramètre catalog.frequent_symptoms), thèmes en tuiles (icône, exemples, ordre : catalogue) ouverts à la place de
 * la grille, carte « Je ne trouve pas mon problème » toujours visible, bouton « Continuer » fixé en bas.
 * Une recherche validée sans résultat est enregistrée (search_misses) pour enrichir le catalogue.
 * Sans JavaScript : recherche par formulaire GET (?q=), thème ouvert par lien (?theme=), cases dans le formulaire.
 */
export default async function RepairPage({ params, searchParams }: PageProps<"/[locale]/request/[token]/repair">) {
  const { locale, token } = await params;
  const { q: rawQuery, error: rawError, theme: rawTheme } = await searchParams;
  const error = rawError === "required" || rawError === "tooMany" ? rawError : null;
  const query = typeof rawQuery === "string" ? rawQuery.trim() : "";
  setRequestLocale(locale as Locale);
  if (!isAcceptableToken(token)) notFound();
  const request = await getRequestSummaryByToken(token);
  if (!request) notFound();

  const t = await getTranslations("Repair");
  const tv = await getTranslations("Vehicle");
  const tj = await getTranslations("Journey");
  const config = getConfig();
  const [selected, maxIssues, catalog, minQueryLength, safetyAlerts, frequentKeys, frequentMax] = await Promise.all([
    listRequestItems(request.id),
    config.getSetting("request.max_issues"),
    loadCatalog(locale),
    config.getSetting("search.min_query_length"),
    config.getSetting("safety.alerts"),
    config.getSetting("catalog.frequent_symptoms"),
    config.getSetting("catalog.frequent_symptoms_max"),
  ]);
  const systems = filterCatalog(catalog, request.energy);
  const outcome = query ? await searchCatalog(query, locale, request.energy) : null;
  if (outcome && !outcome.tooShort && outcome.results.length === 0 && outcome.themes.length === 0) {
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
  const themes = pickerThemes(systems);
  const openTheme = !outcome && typeof rawTheme === "string" && themes.some((theme) => theme.key === rawTheme) ? rawTheme : null;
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
  // La génération reprend souvent le modèle (« Clio IV ») : le modèle n'est alors pas répété.
  const model = request.generationName?.startsWith(request.modelName ?? "") ? null : request.modelName;
  const vehicle = [request.makeName, model, request.generationName].filter((part): part is string => Boolean(part)).join(" ");
  const engine = [request.variantLabel, tv(`energies.${request.energy}`)].filter((part): part is string => Boolean(part)).join(" ");
  const current = STEPS.indexOf("issues") + 1;

  return (
    <div className="repair-step">
      <header className="repair-step__header">
        <Link href={`/request/${token}`} className="repair-step__back" aria-label={t("backToRequest")} data-testid="back-to-request">
          <Icon name="chevron" className="icon--flip" />
        </Link>
        <div className="repair-step__progress">
          <p className="repair-step__step">{t("step", { current, total: STEPS.length, name: tj("steps.issues") })}</p>
          <ol className="repair-step__bars" aria-hidden="true">
            {STEPS.map((step, index) => (
              <li key={step} data-done={index < current || undefined} />
            ))}
          </ol>
        </div>
      </header>
      <h1>{t("title")}</h1>
      <p className="repair-step__vehicle" data-testid="vehicle">
        <Icon name="car" />
        <span>{[vehicle, engine].filter(Boolean).join(" · ")}</span>
      </p>

      <IssuePicker
        key={`${query}|${openTheme ?? ""}`}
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
        recordMiss={recordRepairSearchMissAction}
        error={error}
        initialQuery={query}
        initialOutcome={outcome && !outcome.tooShort ? { results: outcome.results, themes: outcome.themes } : null}
        initialTheme={openTheme}
        minQueryLength={minQueryLength}
      />
    </div>
  );
}
