import type { Metadata } from "next";
import { JourneyLayout } from "@/components/request/JourneyLayout";
import { journeySummary } from "@/lib/requests/journey-summary";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ContactForm } from "@/components/request/ContactForm";
import { StepHeader } from "@/components/request/StepHeader";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { loadCatalog } from "@/lib/catalog/repository";
import { getConfig } from "@/lib/config";
import { contactChannels } from "@/lib/notify";
import { issueLabel } from "@/lib/requests/journey-repository";
import { loadJourney } from "@/lib/requests/journey-service";
import { isAcceptableToken } from "@/lib/requests/token";

export async function generateMetadata({ params }: PageProps<"/[locale]/request/[token]/contact">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Journey.contact" });
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** F4, étape 4 — récapitulatif, coordonnées, acceptation, envoi. */
export default async function ContactPage({ params }: PageProps<"/[locale]/request/[token]/contact">) {
  const { locale, token } = await params;
  setRequestLocale(locale as Locale);
  if (!isAcceptableToken(token)) notFound();
  const journey = await loadJourney(token);
  if (!journey) notFound();
  if (journey.next !== "contact") redirect({ href: `/request/${token}`, locale: locale as Locale });
  const config = getConfig();
  const [catalog, nameMax, availabilityMax] = await Promise.all([
    loadCatalog(locale),
    config.getSetting("request.name_max_length"),
    config.getSetting("request.availability_max_length"),
  ]);
  const t = await getTranslations("Journey");

  const summary = await journeySummary(journey, "contact");  const format = await getFormatter();
  const { request, issues, recipients } = journey;

  return (
    <JourneyLayout summary={summary}>
      <StepHeader back={{ href: `/request/${token}`, label: t("back") }} step="contact" />
      <h1>{t("contact.title")}</h1>
      <p className="lead">{t("contact.intro")}</p>
      <section className="summary" aria-labelledby="recap-title" data-testid="recap">
        <h2 id="recap-title">{t("contact.recapTitle")}</h2>
        <dl className="details">
          <dt>{t("steps.issues")}</dt>
          <dd>{format.list(issues.map((key) => issueLabel(key, catalog) ?? t("toClarify")))}</dd>
          <dt>{t("steps.location")}</dt>
          <dd>{request.locationLabel ?? t("location.approximate")}</dd>
          <dt>{t("steps.garages")}</dt>
          <dd>{format.list(recipients.map((recipient) => recipient.name))}</dd>
        </dl>
      </section>
      <ContactForm token={token} limits={{ name: nameMax, availability: availabilityMax }} channels={contactChannels()} />
      <p className="field__hint">{t("contact.privacy")}</p>
    </JourneyLayout>
  );
}
