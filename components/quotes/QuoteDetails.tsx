import { getFormatter, getTranslations } from "next-intl/server";
import { minorDigits, priceExclVat, type PartsAvailability } from "@/lib/quotes/quote";

export interface QuoteView {
  priceMinor: number;
  currency: string;
  vatRatePercent: number;
  partsMinor: number | null;
  laborMinor: number | null;
  partsAvailability: PartsAvailability;
  partsDelayDays: number | null;
  comment: string | null;
  commentLanguage: string | null;
  commentTranslation: string | null;
  translationLanguage: string | null;
  slots: Date[];
}

/**
 * F5 — un devis : prix ferme TTC (et HT selon le pays), décomposition, pièces, créneaux dans le fuseau du pays,
 * commentaire. Vue du client : commentaire traduit, original consultable ; vue du garage : son texte.
 */
export async function QuoteDetails({
  quote,
  timeZone,
  showExclVat,
  audience,
}: {
  quote: QuoteView;
  timeZone: string;
  showExclVat: boolean;
  audience: "customer" | "garage";
}) {
  const [t, format] = await Promise.all([getTranslations("GarageQuote"), getFormatter()]);
  const money = (minor: number) => format.number(minor / 10 ** minorDigits(quote.currency), { style: "currency", currency: quote.currency }); // hardcode-ok: base décimale
  // hardcode-ok: taux en pourcentage, jusqu'à deux décimales (colonne vat_rate_percent)
  const rate = format.number(quote.vatRatePercent / 100, { style: "percent", maximumFractionDigits: 2 });
  const translated = audience === "customer" && quote.commentTranslation;
  const untranslated = audience === "customer" && quote.comment && !quote.commentTranslation && quote.translationLanguage;

  return (
    <dl className="details" data-testid="quote-details">
      <dt>{t("view.price")}</dt>
      <dd data-testid="quote-price">
        <strong>{t("view.priceInclVat", { price: money(quote.priceMinor) })}</strong>
        {showExclVat && (
          <>
            {" "}
            {t("view.priceExclVat", { price: money(priceExclVat(quote.priceMinor, quote.vatRatePercent)), rate })}
          </>
        )}
      </dd>
      {(quote.partsMinor !== null || quote.laborMinor !== null) && (
        <>
          <dt>{t("breakdown")}</dt>
          <dd>
            <ul>
              {quote.partsMinor !== null && <li>{t("view.partsAmount", { amount: money(quote.partsMinor) })}</li>}
              {quote.laborMinor !== null && <li>{t("view.laborAmount", { amount: money(quote.laborMinor) })}</li>}
            </ul>
          </dd>
        </>
      )}
      <dt>{t("parts")}</dt>
      <dd data-testid="quote-parts">
        {quote.partsAvailability === "to_order"
          ? t("view.partsToOrder", { days: quote.partsDelayDays ?? 0 })
          : t(`partsOptions.${quote.partsAvailability}`)}
      </dd>
      <dt>{t("view.slots")}</dt>
      <dd>
        <ul data-testid="quote-slots">
          {quote.slots.map((slot) => (
            <li key={slot.toISOString()}>
              <time dateTime={slot.toISOString()}>{format.dateTime(slot, { dateStyle: "full", timeStyle: "short", timeZone })}</time>
            </li>
          ))}
        </ul>
      </dd>
      {quote.comment && (
        <>
          <dt>{t("view.comment")}</dt>
          <dd data-testid="quote-comment">
            {translated ? (
              <>
                <p lang={quote.translationLanguage ?? undefined}>{quote.commentTranslation}</p>
                <p className="field__hint">{t("view.translated")}</p>
                <details>
                  <summary>{t("view.original")}</summary>
                  <p lang={quote.commentLanguage ?? undefined}>{quote.comment}</p>
                </details>
              </>
            ) : (
              <>
                <p lang={quote.commentLanguage ?? undefined}>{quote.comment}</p>
                {untranslated && <p className="field__hint">{t("view.notTranslated")}</p>}
              </>
            )}
          </dd>
        </>
      )}
    </dl>
  );
}
