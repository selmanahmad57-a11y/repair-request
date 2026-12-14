import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { loadCatalog } from "@/lib/catalog/repository";
import { DeclineForm } from "@/components/garage/DeclineForm";
import { QuoteForm } from "@/components/garage/QuoteForm";
import { GarageSheet } from "@/components/request/GarageSheet";
import { QuoteDetails } from "@/components/quotes/QuoteDetails";
import { requireGarage } from "@/lib/garages/auth";
import { CancelForm } from "@/components/appointments/CancelForm";
import { cancelByGarageAction } from "@/app/[locale]/garage/requests/appointment-actions";
import { canCancel } from "@/lib/appointments/appointment";
import { garageAppointment } from "@/lib/appointments/repository";
import { slotBounds } from "@/lib/quotes/quote";
import { quoteContext } from "@/lib/quotes/service";
import { getReceivedRequest } from "@/lib/garages/received-requests";
import { issueLabel } from "@/lib/requests/journey-repository";

export async function generateMetadata({ params }: PageProps<"/[locale]/garage/requests/[id]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "GarageRequests" });
  return { title: t("detailTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * F4, F5 — demande reçue, vue par un garage destinataire (sinon 404) : véhicule, pannes, fiche IA et photos, contact ;
 * réponse (devis ou refus) tant que la demande est ouverte, puis la réponse donnée.
 */
export default async function ReceivedRequestPage({ params, searchParams }: PageProps<"/[locale]/garage/requests/[id]">) {
  const { locale, id } = await params;
  const { answered, declined, cancel, cancelled } = await searchParams;
  const cancelError = cancel === "reasonRequired" || cancel === "closed" ? cancel : null;
  setRequestLocale(locale as Locale);
  const garageId = await requireGarage(locale);
  if (!UUID.test(id)) notFound();
  const received = await getReceivedRequest(garageId, id);
  if (!received) notFound();
  const { recipient, request, customer, issues, plate, description, media, quote } = received;
  const [t, tj, tv, tq, catalog, format, context] = await Promise.all([
    getTranslations("GarageRequests"),
    getTranslations("Journey"),
    getTranslations("Vehicle"),
    getTranslations("GarageQuote"),
    loadCatalog(locale),
    getFormatter(),
    quoteContext(id, garageId),
  ]);
  const [ta, appointment] = await Promise.all([getTranslations("Appointments"), garageAppointment(garageId, id)]);
  if (!context) notFound();
  const open =
    recipient.status === "sent" && (request.status === "sent" || request.status === "answered") && request.expiresAt !== null && request.expiresAt > new Date();
  const mediaUrl = (mediaId: string) => `/${locale}/garage/requests/${id}/media/${mediaId}`;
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
      {cancelled === "1" && (
        <p className="notice" role="status" data-testid="appointment-cancelled-notice">
          {ta("cancelledNotice")}
        </p>
      )}
      {appointment && context && (
        <section aria-labelledby="appointment-title" className="summary" data-testid="garage-appointment" data-status={appointment.status}>
          <h2 id="appointment-title">{ta("garageTitle")}</h2>
          <p data-testid="garage-appointment-date">
            {ta("garageWhen", {
              date: format.dateTime(appointment.startsAt, { dateStyle: "full", timeStyle: "short", timeZone: context.country.timezone }),
            })}
          </p>
          {appointment.status === "cancelled" ? (
            <p data-testid="garage-appointment-cancelled">
              {appointment.cancelledBy === "garage"
                ? ta("cancelledByGarage", { reason: appointment.cancelReason ? ta(`cancelReasons.${appointment.cancelReason}`) : "" })
                : ta("cancelledByCustomer", { reason: appointment.cancelReason ? ta(`cancelReasons.${appointment.cancelReason}`) : "" })}
            </p>
          ) : (
            canCancel(appointment.startsAt, new Date()) && (
              <>
                <h3>{ta("cancelTitle")}</h3>
                <p className="field__hint">{ta("garageCancelHint")}</p>
                <CancelForm action={cancelByGarageAction} hidden={{ requestId: id }} party="garage" error={cancelError} />
              </>
            )
          )}
        </section>
      )}
      {description && (
        <section aria-labelledby="sheet-title">
          <h2 id="sheet-title">{t("description")}</h2>
          <GarageSheet
            analysis={description}
            photos={media.filter((item) => item.kind === "photo")}
            voice={media.find((item) => item.kind === "audio")}
            mediaUrl={mediaUrl}
            locale={locale}
          />
        </section>
      )}

      <section aria-labelledby="answer-title">
        <h2 id="answer-title">{tq("title")}</h2>
        {answered === "1" && (
          <p className="notice" role="status" data-testid="quote-sent">
            {tq("sent")}
          </p>
        )}
        {declined === "1" && (
          <p className="notice" role="status" data-testid="decline-sent">
            {tq("declined")}
          </p>
        )}
        {open ? (
          <>
            <p>{tq("intro")}</p>
            <QuoteForm
              requestId={id}
              currency={context.country.currency}
              limits={{
                maxSlots: context.options.maxSlots,
                priceMax: format.number(context.options.priceMax, { style: "currency", currency: context.country.currency, maximumFractionDigits: 0 }),
                partsDelayMaxDays: context.options.partsDelayMaxDays,
                commentMaxLength: context.options.commentMaxLength,
                minHoursAhead: context.options.minHoursAhead,
                maxDaysAhead: context.options.maxDaysAhead,
                ...slotBounds(context.options),
              }}
            />
            <h3>{tq("declineTitle")}</h3>
            <DeclineForm requestId={id} />
          </>
        ) : quote ? (
          <QuoteDetails quote={quote} timeZone={context.country.timezone} showExclVat={context.showExclVat} audience="garage" />
        ) : recipient.status === "declined" && recipient.declineReason ? (
          <p data-testid="decline-reason">{tq("declinedWith", { reason: tq(`declineReasons.${recipient.declineReason}`) })}</p>
        ) : (
          <p data-testid="answer-closed">{tq("closed")}</p>
        )}
      </section>
    </>
  );
}
