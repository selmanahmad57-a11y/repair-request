import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { VEHICLE_TYPES, type VehicleType } from "@/lib/garages/capabilities";
import { loadCatalog } from "@/lib/catalog/repository";
import { issueLabel } from "@/lib/requests/journey-repository";
import { loadJourney } from "@/lib/requests/journey-service";
import { isAcceptableToken } from "@/lib/requests/token";
import { QuoteDetails } from "@/components/quotes/QuoteDetails";
import { getConfig } from "@/lib/config";
import { listQuotes } from "@/lib/quotes/repository";

export async function generateMetadata({ params }: PageProps<"/[locale]/request/[token]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Request" });
  // Le lien contient le jeton d'accès : jamais indexé, jamais transmis en Referer
  // (doublé par les en-têtes X-Robots-Tag et Referrer-Policy de next.config.ts).
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/**
 * Demande en cours (fin de F1), ouverte par son jeton d'accès (256 bits ; refusé sous 128 bits sans requête en base).
 * La plaque n'est jamais déchiffrée ici : seule sa présence est indiquée.
 */
export default async function RequestPage({ params, searchParams }: PageProps<"/[locale]/request/[token]">) {
  const { locale, token } = await params;
  setRequestLocale(locale as Locale);
  if (!isAcceptableToken(token)) notFound();
  const journey = await loadJourney(token);
  if (!journey) notFound();
  const { request, issues, recipients, state } = journey;
  const tj = await getTranslations("Journey");
  const format = await getFormatter();
  const catalog = await loadCatalog(locale);
  const issueLabels = issues.map((key) => issueLabel(key, catalog) ?? tj("toClarify"));
  const draft = request.status === "draft";
  const justSent = (await searchParams).sent === "1";

  const t = await getTranslations("Request");
  const tv = await getTranslations("Vehicle");
  const options = await getTranslations("GarageOptions");
  const tq = await getTranslations("GarageQuote");
  const config = getConfig();
  const [quotes, country, showExclVat] = draft
    ? [[], null, false]
    : await Promise.all([
        listQuotes(request.id),
        config.getCountry(request.countryCode),
        config.getSetting("quote.show_price_excl_vat", request.countryCode),
      ]);

  // Paramètre vehicle.types : une valeur retirée de la liste depuis n'est plus affichée.
  const vehicleTypeLabel = (VEHICLE_TYPES as readonly (string | null)[]).includes(request.vehicleType)
    ? options(`vehicleTypes.${request.vehicleType as VehicleType}`)
    : null;

  return (
    <>
      <h1>{draft ? t("title") : tj("tracking.title")}</h1>
      <p className="lead">{draft ? t("intro") : tj("tracking.intro")}</p>
      {justSent && !draft && (
        <p className="notice" role="status" data-testid="request-sent">
          {tj("tracking.sentNotice")}
        </p>
      )}

      <section className="summary" aria-labelledby="request-vehicle-title">
        <h2 id="request-vehicle-title">{t("vehicleTitle")}</h2>
        <ol className="summary__vehicle">
          {[request.makeName, request.modelName, request.generationName, tv(`energies.${request.energy}`), vehicleTypeLabel, request.variantLabel]
            .filter((part): part is string => Boolean(part))
            .map((part) => (
              <li key={part}>{part}</li>
            ))}
        </ol>
        <dl className="details">
          {request.displacementCc !== null && (
            <>
              <dt>{t("displacement")}</dt>
              <dd>{tv("displacementValue", { value: request.displacementCc })}</dd>
            </>
          )}
          {(request.powerKw !== null || request.powerHp !== null) && (
            <>
              <dt>{t("power")}</dt>
              <dd>
                {request.powerKw !== null
                  ? tv("powerKwValue", { value: request.powerKw })
                  : t("powerHpValue", { value: request.powerHp ?? 0 })}
              </dd>
            </>
          )}
          <dt>{t("plate")}</dt>
          <dd data-testid="plate-status">{request.hasPlate ? t("plateSaved") : t("plateNone")}</dd>
          {request.preferredGarageName && request.preferredGarageSlug && (
            <>
              <dt>{t("preferredGarage")}</dt>
              <dd data-testid="preferred-garage">
                <Link href={`/garages/${request.preferredGarageSlug}`}>{request.preferredGarageName}</Link>
              </dd>
            </>
          )}
        </dl>
      </section>

      {draft ? (
        <section aria-labelledby="journey-title">
          <h2 id="journey-title">{tj("steps.title")}</h2>
          <ol className="journey-steps" data-testid="journey-steps">
            <li data-step="issues" data-done={state.issueCount > 0}>
              <h3>{tj("steps.issues")}</h3>
              <p>{issueLabels.length > 0 ? format.list(issueLabels) : t("nextStep")}</p>
              <Link href={`/request/${token}/repair`} className={state.issueCount > 0 ? "button button--secondary" : "button"}>
                {state.issueCount > 0 ? tj("steps.change") : t("chooseRepair")}
              </Link>{" "}
              <Link href={`/request/${token}/describe`} className="button button--secondary">
                {t("describe")}
              </Link>
            </li>
            <li data-step="location" data-done={state.hasLocation}>
              <h3>{tj("steps.location")}</h3>
              {state.hasLocation && <p>{request.locationLabel ?? tj("location.approximate")}</p>}
              {state.issueCount > 0 && (
                <Link href={`/request/${token}/location`} className={state.hasLocation ? "button button--secondary" : "button"}>
                  {state.hasLocation ? tj("steps.change") : tj("steps.open")}
                </Link>
              )}
            </li>
            <li data-step="garages" data-done={state.selectedGarages > 0}>
              <h3>{tj("steps.garages")}</h3>
              {recipients.length > 0 && <p>{format.list(recipients.map((recipient) => recipient.name))}</p>}
              {state.hasLocation && state.issueCount > 0 && (
                <Link href={`/request/${token}/garages`} className={recipients.length > 0 ? "button button--secondary" : "button"}>
                  {recipients.length > 0 ? tj("steps.change") : tj("steps.open")}
                </Link>
              )}
            </li>
            <li data-step="contact" data-done={false}>
              <h3>{tj("steps.contact")}</h3>
              {journey.next === "contact" && (
                <Link href={`/request/${token}/contact`} className="button">
                  {tj("steps.open")}
                </Link>
              )}
            </li>
          </ol>
        </section>
      ) : (
        <section aria-labelledby="tracking-title">
          <h2 id="tracking-title">{tj("tracking.statusTitle")}</h2>
          <p data-testid="request-status">{tj(`status.${request.status}`)}</p>
          {request.sentAt && <p>{tj("tracking.sentAt", { date: format.dateTime(request.sentAt, { dateStyle: "long", timeStyle: "short" }) })}</p>}
          {request.status === "sent" && request.expiresAt && (
            <p>{tj("tracking.expiresAt", { date: format.dateTime(request.expiresAt, { dateStyle: "long", timeStyle: "short" }) })}</p>
          )}
          {request.status === "expired" && (
            <p>
              {tj("tracking.expiredText")} <Link href="/vehicle">{tj("tracking.newRequest")}</Link>
            </p>
          )}
          <p>{format.list(issueLabels)}</p>
          <h3>{tj("tracking.recipientsTitle")}</h3>
          <ul data-testid="recipients">
            {recipients.map((recipient) => (
              <li key={recipient.garageId}>
                <Link href={`/garages/${recipient.slug}`}>{recipient.name}</Link>{tj("separator")}{tj(`recipientStatus.${recipient.status}`)}
                {recipient.total > 1 && <>{" "}{tj("inParentheses", { text: tj("coverage", { covered: recipient.covered.length, total: recipient.total }) })}</>}
                {recipient.status === "declined" && recipient.declineReason && (
                  <>
                    {" "}
                    {tj("inParentheses", { text: tq(`declineReasons.${recipient.declineReason}`) })}
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className="field__hint">{tj("tracking.keepLink")}</p>
        </section>
      )}

      {country && quotes.length > 0 && (
        <section aria-labelledby="quotes-title">
          <h2 id="quotes-title">{tq("received.title", { count: quotes.length })}</h2>
          <p className="field__hint">{tq("received.intro")}</p>
          <ul className="quotes" data-testid="quotes">
            {quotes.map((quote) => {
              const recipient = recipients.find((r) => r.garageId === quote.garageId);
              return (
                <li key={quote.id} data-garage={quote.garageSlug}>
                  <h3>
                    <Link href={`/garages/${quote.garageSlug}`}>{quote.garageName}</Link>
                    {quote.garageCity && <>{tj("separator")}{quote.garageCity}</>}
                  </h3>
                  {recipient && recipient.total > 1 && <p>{tj("coverage", { covered: recipient.covered.length, total: recipient.total })}</p>}
                  <QuoteDetails quote={quote} timeZone={country.timezone} showExclVat={showExclVat} audience="customer" />
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
