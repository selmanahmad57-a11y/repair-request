import type { Metadata } from "next";
import { JourneyLayout } from "@/components/request/JourneyLayout";
import { journeySummary } from "@/lib/requests/journey-summary";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { saveLocationAction } from "@/app/[locale]/request/journey-actions";
import { GeolocateButton } from "@/components/request/GeolocateButton";
import { StepHeader } from "@/components/request/StepHeader";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { canOpen } from "@/lib/requests/journey";
import { loadJourney } from "@/lib/requests/journey-service";
import { isAcceptableToken } from "@/lib/requests/token";
import { SubmitButton } from "@/components/SubmitButton";

export async function generateMetadata({ params }: PageProps<"/[locale]/request/[token]/location">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Journey.location" });
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const ERRORS = ["required", "notFound", "unavailable"] as const;

/** F4, étape 2 — ville ou position (avec l'accord de l'automobiliste), pour trouver les garages proches. */
export default async function LocationPage({ params, searchParams }: PageProps<"/[locale]/request/[token]/location">) {
  const { locale, token } = await params;
  setRequestLocale(locale as Locale);
  if (!isAcceptableToken(token)) notFound();
  const journey = await loadJourney(token);
  if (!journey) notFound();
  if (!canOpen("location", journey.state)) redirect({ href: `/request/${token}`, locale: locale as Locale });
  const { error: rawError, city } = await searchParams;
  const error = ERRORS.find((value) => value === rawError) ?? null;
  const t = await getTranslations("Journey");

  const summary = await journeySummary(journey, "garages");
  return (
    <JourneyLayout summary={summary}>
      <StepHeader back={{ href: `/request/${token}`, label: t("back") }} step="garages" />
      <h1>{t("location.title")}</h1>
      <p className="lead">{t("location.intro")}</p>
      {journey.state.hasLocation && (
        <p data-testid="current-location">{t("location.current", { label: journey.request.locationLabel ?? t("location.approximate") })}</p>
      )}
      <form action={saveLocationAction} className="form" noValidate>
        <input type="hidden" name="token" value={token} />
        <div className="field">
          <label htmlFor="city">{t("location.cityLabel")}</label>
          <p id="city-hint" className="field__hint">
            {t("location.cityHint")}
          </p>
          <input
            id="city"
            name="city"
            type="text"
            autoComplete="address-level2"
            defaultValue={typeof city === "string" ? city : ""}
            required
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? "city-hint city-error" : "city-hint"}
          />
          {error && (
            <p id="city-error" className="field__error" role="alert">
              {t(`location.errors.${error}`)}
            </p>
          )}
        </div>
        <SubmitButton className="button step-bar__submit">
          {t("location.submit")}
        </SubmitButton>
      </form>
      <p>{t("location.or")}</p>
      <GeolocateButton token={token} action={saveLocationAction} />
    </JourneyLayout>
  );
}
