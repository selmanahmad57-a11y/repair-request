import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { SignupForm } from "@/components/garage/SignupForm";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { cachedLookup } from "@/lib/company-registry";
import { isValidSiret, normalizeSiret } from "@/lib/company-registry/siret";
import { getConfig } from "@/lib/config";
import { evaluateEligibility } from "@/lib/garages/eligibility";
import { garageExists } from "@/lib/garages/repository";

/**
 * F8 — inscription, étape 2 : informations du registre (lues dans le cache rempli à l'étape 1, sans nouvel appel au
 * registre : la limite par IP de l'étape 1 ne peut pas être contournée), résultat annoncé des contrôles, compte.
 */
export default async function GarageSignupDetailsPage({ params, searchParams }: PageProps<"/[locale]/garage/signup/details">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const raw = (await searchParams).siret;
  const siret = normalizeSiret(typeof raw === "string" ? raw : "");
  if (!isValidSiret(siret)) redirect({ href: "/garage/signup", locale: locale as Locale });

  const t = await getTranslations("Garage");
  const config = getConfig();
  const country = await config.getSetting("platform.default_country");
  if (await garageExists(country, siret)) {
    return (
      <>
        <h1>{t("details.title")}</h1>
        <p role="alert">{t("details.alreadyRegistered")}</p>
        <p>
          <Link href="/garage/login" className="button">
            {t("signup.loginLink")}
          </Link>
        </p>
      </>
    );
  }
  const lookup = await cachedLookup(country, siret);
  if (!lookup || lookup.status === "unavailable") {
    return redirect({ href: { pathname: "/garage/signup", query: { siret } }, locale: locale as Locale });
  }

  const format = await getFormatter();
  const [allowedCodes, textMaxLength] = await Promise.all([
    config.getSetting("garage.allowed_activity_codes", country),
    config.getSetting("garage.text_max_length"),
  ]);
  const record = lookup.status === "found" ? lookup.record : null;
  const eligibility = evaluateEligibility(record, allowedCodes);

  return (
    <>
      <h1>{t("details.title")}</h1>
      <p>
        <Link href={{ pathname: "/garage/signup", query: { siret } }}>{t("details.changeSiret")}</Link>
      </p>
      {record ? (
        <section className="summary" aria-labelledby="registry-title">
          <h2 id="registry-title">{t("details.registryTitle")}</h2>
          <dl className="details">
            <dt>{t("details.siret")}</dt>
            <dd dir="ltr">{record.siret}</dd>
            <dt>{t("details.legalName")}</dt>
            <dd>{record.legalName}</dd>
            <dt>{t("details.address")}</dt>
            <dd>{record.address}</dd>
            <dt>{t("details.activity")}</dt>
            <dd dir="ltr">{format.list(record.activityCodes)}</dd>
          </dl>
          <p className="field__hint">{t("details.registrySource")}</p>
        </section>
      ) : (
        <p className="lead">{t("details.notFound")}</p>
      )}
      {eligibility.status === "pending_review" && record && (
        <div className="notice" data-testid="pending-notice">
          <p>{t("details.pendingNotice")}</p>
          <ul>
            {eligibility.reasons.map((reason) => (
              <li key={reason}>{t(`details.reasons.${reason}`)}</li>
            ))}
          </ul>
        </div>
      )}
      <SignupForm
        siret={siret}
        defaultName={record ? (record.tradeName ?? record.legalName) : ""}
        manualAddress={!record}
        textMaxLength={textMaxLength}
      />
    </>
  );
}
