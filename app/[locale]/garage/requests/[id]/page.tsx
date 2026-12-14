import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { loadCatalog } from "@/lib/catalog/repository";
import { requireGarage } from "@/lib/garages/auth";
import { getReceivedRequest } from "@/lib/garages/received-requests";
import { issueLabel } from "@/lib/requests/journey-repository";

export async function generateMetadata({ params }: PageProps<"/[locale]/garage/requests/[id]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "GarageRequests" });
  return { title: t("detailTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** F4 — demande reçue, vue par un garage destinataire (sinon 404). La réponse (F5) arrive en S15. */
export default async function ReceivedRequestPage({ params }: PageProps<"/[locale]/garage/requests/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale as Locale);
  const garageId = await requireGarage(locale);
  if (!UUID.test(id)) notFound();
  const received = await getReceivedRequest(garageId, id);
  if (!received) notFound();
  const { recipient, request, customer, issues, plate } = received;
  const [t, tj, tv, catalog, format] = await Promise.all([
    getTranslations("GarageRequests"),
    getTranslations("Journey"),
    getTranslations("Vehicle"),
    loadCatalog(locale),
    getFormatter(),
  ]);
  const covered = new Set(recipient.covered);

  return (
    <>
      <p>
        <Link href="/garage/requests">{t("backToList")}</Link>
      </p>
      <h1>{t("detailTitle")}</h1>
      <p data-testid="received-status">{tj(`recipientStatus.${recipient.status}`)}</p>
      {request.expiresAt && recipient.status === "sent" && (
        <p>{t("expires", { date: format.dateTime(request.expiresAt, { dateStyle: "long", timeStyle: "short" }) })}</p>
      )}
      <dl className="details" data-testid="received-request">
        <dt>{t("vehicle")}</dt>
        <dd>{[request.makeName, request.modelName, request.generationName, tv(`energies.${request.energy}`), request.variantLabel].filter(Boolean).join(" ")}</dd>
        <dt>{t("plate")}</dt>
        <dd dir="ltr">{plate ?? t("plateNone")}</dd>
        <dt>{t("issues")}</dt>
        <dd>
          <ul data-testid="received-issues">
            {issues.map((key, index) => (
              <li key={key ?? `unclassified-${index}`} data-covered={covered.has(index)}>
                {issueLabel(key, catalog) ?? tj("toClarify")}
                {!covered.has(index) && <>{" "}{tj("inParentheses", { text: t("notCovered") })}</>}
              </li>
            ))}
          </ul>
        </dd>
        <dt>{t("location")}</dt>
        <dd>
          {request.locationLabel ?? tj("location.approximate")}
          {recipient.distanceKm !== null && <>{tj("separator")}{tj("garages.distance", { km: format.number(recipient.distanceKm) })}</>}
        </dd>
        {request.availability && (
          <>
            <dt>{t("availability")}</dt>
            <dd>{request.availability}</dd>
          </>
        )}
        {customer && (
          <>
            <dt>{t("contact")}</dt>
            <dd data-testid="received-contact">
              {customer.name}
              {customer.email && (
                <>
                  {tj("separator")}
                  <a href={`mailto:${customer.email}`} dir="ltr">
                    {customer.email}
                  </a>
                </>
              )}
              {customer.phone && (
                <>
                  {tj("separator")}
                  <a href={`tel:${customer.phone}`} dir="ltr">
                    {customer.phone}
                  </a>
                </>
              )}
            </dd>
          </>
        )}
      </dl>
      <p className="field__hint">{t("replySoon")}</p>
    </>
  );
}
