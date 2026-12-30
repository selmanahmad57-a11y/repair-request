import type { Metadata } from "next";
import { JourneyLayout } from "@/components/request/JourneyLayout";
import { journeySummary } from "@/lib/requests/journey-summary";
import { loadJourney } from "@/lib/requests/journey-service";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { confirmProposalsAction } from "@/app/[locale]/request/actions";
import { DescribeForm } from "@/components/describe/DescribeForm";
import { SafetyAlerts } from "@/components/safety/SafetyAlerts";
import { StepHeader } from "@/components/request/StepHeader";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { filterCatalog } from "@/lib/catalog/applicability";
import { loadCatalog } from "@/lib/catalog/repository";
import { getConfig } from "@/lib/config";
import { catalogEntries } from "@/lib/description/catalog-context";
import { mediaLimits } from "@/lib/description/media";
import { GarageSheet } from "@/components/request/GarageSheet";
import { countDescriptionAnalyses, latestDescriptionAnalysis, listAnalysisMedia } from "@/lib/description/repository";
import { safetyTopics } from "@/lib/safety/alerts";
import { getRequestSummaryByToken } from "@/lib/requests/repository";
import { isAcceptableToken } from "@/lib/requests/token";
import { SubmitButton } from "@/components/SubmitButton";

export async function generateMetadata({ params }: PageProps<"/[locale]/request/[token]/describe">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Describe" });
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/**
 * F3 — « Je ne trouve pas ma panne » : description libre par texte, analysée par l'IA.
 * Résultat présenté comme une estimation indicative, jamais comme un diagnostic ; le prix ferme vient du garage.
 * La fiche destinée au garage est affichée dans la langue du garage (attribut lang), telle qu'il la recevra.
 */
export default async function DescribePage({ params, searchParams }: PageProps<"/[locale]/request/[token]/describe">) {
  const { locale, token } = await params;
  const confirmedNow = (await searchParams).confirmed === "1";
  setRequestLocale(locale as Locale);
  if (!isAcceptableToken(token)) notFound();
  const request = await getRequestSummaryByToken(token);
  if (!request) notFound();

  const journey = await loadJourney(token);
  if (!journey) notFound();
  const summary = await journeySummary(journey, "issues");
  const config = getConfig();
  const [t, analysis, count, minLength, maxLength, maxAnalyses, safetyAlerts, catalog, limits] = await Promise.all([
    getTranslations("Describe"),
    latestDescriptionAnalysis(request.id),
    countDescriptionAnalyses(request.id),
    config.getSetting("ai.description_min_length"),
    config.getSetting("ai.description_max_length"),
    config.getSetting("ai.max_analyses_per_request"),
    config.getSetting("safety.alerts"),
    loadCatalog(locale),
    mediaLimits(),
  ]);
  const media = analysis ? await listAnalysisMedia(request.id, analysis.id) : [];
  const photos = media.filter((item) => item.kind === "photo");
  const voice = media.find((item) => item.kind === "audio");
  const mediaUrl = (id: string) => `/${locale}/request/${token}/media/${id}`;
  const entries = new Map(catalogEntries(filterCatalog(catalog, request.energy)).map((entry) => [entry.key, entry]));
  const percent = new Intl.NumberFormat(locale, { style: "percent" });
  const money = analysis ? new Intl.NumberFormat(locale, { style: "currency", currency: analysis.currency, maximumFractionDigits: 0 }) : null;
  const proposals = analysis?.proposals.flatMap((p) => {
    const entry = entries.get(p.key);
    return entry ? [{ ...p, label: entry.label, systemKey: entry.systemKey }] : [];
  });
  const topics = proposals ? safetyTopics(proposals, safetyAlerts) : [];
  const confirmed = analysis?.confirmedKeys ? new Set(analysis.confirmedKeys) : null;

  return (
    <JourneyLayout summary={summary}>
      <StepHeader back={{ href: `/request/${token}`, label: t("backToRequest") }} step="issues" />
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro")}</p>

      {analysis && (
        <section aria-labelledby="result-title" className="summary" data-testid="describe-result" data-status={analysis.status}>
          <h2 id="result-title">{t("result.title")}</h2>
          <SafetyAlerts topics={topics} urgent />
          {analysis.status === "to_clarify" && (
            <p className="notice" data-testid="to-clarify">
              {t("result.toClarify")}
            </p>
          )}
          {analysis.status === "degraded" && (
            <p className="notice" data-testid="degraded">
              {t("result.degraded")}
            </p>
          )}
          {analysis.customerEstimate && money && (
            <dl className="details" data-testid="customer-estimate">
              <dt>{t("result.cause")}</dt>
              <dd>{analysis.customerEstimate.probableCause}</dd>
              <dt>{t("result.price")}</dt>
              <dd>
                {t("result.priceRange", {
                  min: money.format(analysis.customerEstimate.priceMin),
                  max: money.format(analysis.customerEstimate.priceMax),
                })}
              </dd>
            </dl>
          )}
          {analysis.status !== "degraded" && <p className="field__hint">{t("result.disclaimer")}</p>}

          {proposals && proposals.length > 0 && (
            <form action={confirmProposalsAction} className="form" data-testid="proposals">
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="analysisId" value={analysis.id} />
              <fieldset>
                <legend>{t("result.proposalsLegend")}</legend>
                <p className="field__hint">{t("result.proposalsHint")}</p>
                <div className="choices">
                  {proposals.map((p) => (
                    <label key={p.key} className="choice">
                      <input type="checkbox" name="proposal" value={p.key} defaultChecked={confirmed ? confirmed.has(p.key) : true} />
                      <span>
                        {p.label} <span className="field__hint">{t("result.confidence", { value: percent.format(p.confidence) })}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <SubmitButton className="button" data-testid="confirm-proposals">
                {t("result.confirm")}
              </SubmitButton>
              {(confirmedNow || confirmed) && (
                <p className="notice" role="status" data-testid="proposals-confirmed">
                  {t("result.confirmed")}
                </p>
              )}
            </form>
          )}

          <details className="catalog__entry">
            <summary>{t("result.garagePreview")}</summary>
            <GarageSheet analysis={analysis} photos={photos} voice={voice} mediaUrl={mediaUrl} locale={analysis.garageLanguage} />
          </details>
        </section>
      )}

      <section aria-labelledby="describe-form-title">
        <h2 id="describe-form-title">{analysis ? t("again") : t("formTitle")}</h2>
        {count < maxAnalyses ? (
          <DescribeForm
            token={token}
            limits={{
              minLength,
              maxLength,
              photosMax: limits.photosMax,
              photoMaxDimension: limits.photoMaxDimension,
              photoQuality: limits.photoQuality,
              voiceMaxSeconds: limits.voiceMaxSeconds,
              voiceMaxBytes: limits.voiceMaxBytes,
            }}
          />
        ) : (
          <p className="notice" data-testid="describe-limit">
            {t("errors.limitReached")}
          </p>
        )}
      </section>
      <p>
        <Link href={`/request/${token}/repair`}>{t("backToCatalog")}</Link>
      </p>
    </JourneyLayout>
  );
}
