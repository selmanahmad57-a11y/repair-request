import type { Metadata } from "next";
import { JourneyLayout } from "@/components/request/JourneyLayout";
import { journeySummary } from "@/lib/requests/journey-summary";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { saveGaragesAction } from "@/app/[locale]/request/journey-actions";
import { StepHeader } from "@/components/request/StepHeader";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { loadCatalog } from "@/lib/catalog/repository";
import { getConfig } from "@/lib/config";
import { canOpen } from "@/lib/requests/journey";
import { issueLabel } from "@/lib/requests/journey-repository";
import { candidatesFor, loadJourney } from "@/lib/requests/journey-service";
import { isAcceptableToken } from "@/lib/requests/token";
import { SubmitButton } from "@/components/SubmitButton";

export async function generateMetadata({ params }: PageProps<"/[locale]/request/[token]/garages">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Journey.garages" });
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const ERRORS = ["required", "tooMany"] as const;

/**
 * F4, étape 3 — garages proposés (moteur de sélection : profil complet, zone, compatibilité, couverture, tri) ;
 * l'automobiliste en choisit de 1 à request.max_garages. Ce que chacun couvre est indiqué (« couvre 1 sur 2 »).
 */
export default async function GaragesPage({ params, searchParams }: PageProps<"/[locale]/request/[token]/garages">) {
  const { locale, token } = await params;
  setRequestLocale(locale as Locale);
  if (!isAcceptableToken(token)) notFound();
  const journey = await loadJourney(token);
  if (!journey) notFound();
  if (!canOpen("garages", journey.state)) redirect({ href: `/request/${token}`, locale: locale as Locale });
  const rawError = (await searchParams).error;
  const error = ERRORS.find((value) => value === rawError) ?? null;
  const [matches, max, catalog] = await Promise.all([
    candidatesFor(journey),
    getConfig().getSetting("request.max_garages"),
    loadCatalog(locale),
  ]);
  const t = await getTranslations("Journey");

  const summary = await journeySummary(journey, "garages");  const format = await getFormatter();
  const { request, issues, recipients } = journey;
  const chosen = new Set(
    recipients.length > 0 ? recipients.map((r) => r.garageId) : request.preferredGarageId !== null ? [request.preferredGarageId] : [],
  );
  const preferredMissing = request.preferredGarageId !== null && !matches.some((m) => m.garage.id === request.preferredGarageId);
  const label = (key: string | null) => issueLabel(key, catalog) ?? t("toClarify");

  return (
    <JourneyLayout summary={summary}>
      <StepHeader back={{ href: `/request/${token}`, label: t("back") }} step="garages" />
      <h1>{t("garages.title")}</h1>
      <p className="lead">{t("garages.intro", { max })}</p>
      {preferredMissing && request.preferredGarageName && (
        <p className="notice" data-testid="preferred-missing">
          {t("garages.preferredMissing", { name: request.preferredGarageName })}
        </p>
      )}
      {matches.length === 0 ? (
        <section className="notice" data-testid="no-garage">
          <p>{t("garages.none")}</p>
          <p>
            <Link href={`/request/${token}/location`}>{t("garages.changeLocation")}</Link>
          </p>
        </section>
      ) : (
        <form action={saveGaragesAction} className="form" noValidate>
          <input type="hidden" name="token" value={token} />
          <fieldset aria-describedby={error ? "garages-error" : undefined}>
            <legend>{t("garages.legend", { max })}</legend>
            <ul className="garage-choices" data-testid="garage-choices">
              {matches.map((match) => {
                const { garage } = match;
                const id = `garage-${garage.id}`;
                const tags = [
                  match.specialistMatch && t("garages.specialist"),
                  match.brandMatch && t("garages.brand"),
                  garage.languages.includes(locale) && t("garages.speaksLanguage"),
                ].filter((tag): tag is string => Boolean(tag));
                return (
                  <li key={garage.id} className="garage-choice" data-garage={garage.slug}>
                    <input type="checkbox" id={id} name="garage" value={garage.id} defaultChecked={chosen.has(garage.id)} />
                    <label htmlFor={id}>
                      <strong>{garage.name}</strong>
                      {garage.city && <>{t("separator")}{garage.city}</>}
                    </label>
                    <ul className="garage-choice__facts">
                      {garage.distanceKm != null && (
                        <li>{t("garages.distance", { km: format.number(garage.distanceKm, { maximumFractionDigits: 1 }) })}</li>
                      )}
                      <li data-testid="coverage">
                        {match.total > 1
                          ? t("garages.coverage", { covered: match.covered.length, total: match.total, issues: format.list(match.covered.map((i) => label(issues[i] ?? null))) })
                          : t("garages.coversAll")}
                      </li>
                      {tags.map((tag) => (
                        <li key={tag}>{tag}</li>
                      ))}
                    </ul>
                    <Link href={`/garages/${garage.slug}`} target="_blank">
                      {t("garages.publicPage", { name: garage.name })}
                    </Link>
                  </li>
                );
              })}
            </ul>
            {error && (
              <p id="garages-error" className="field__error" role="alert">
                {t(`garages.errors.${error}`, { max })}
              </p>
            )}
          </fieldset>
          <div className="step-bar">
            <SubmitButton className="button step-bar__submit" data-testid="garages-submit">
              {t("garages.submit")}
            </SubmitButton>
          </div>
        </form>
      )}
    </JourneyLayout>
  );
}
