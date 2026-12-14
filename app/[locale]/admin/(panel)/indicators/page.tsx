import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { loadIndicators } from "@/lib/admin/indicators";
import { parsePeriod, type Money } from "@/lib/admin/kpi";
import { requireAdmin } from "@/lib/admin/session";
import { getConfig } from "@/lib/config";

// hardcode-ok: secondes par heure
const SECONDS_PER_HOUR = 3600;

/** §10 — tableau des indicateurs et seuils de décision, sur une période glissante choisie parmi celles du paramètre. */
export default async function AdminIndicatorsPage({ params, searchParams }: PageProps<"/[locale]/admin/indicators">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  await requireAdmin(locale);
  const periods = await getConfig().getSetting("kpi.periods_days");
  const days = parsePeriod((await searchParams).days, periods);
  const [t, format, kpi] = await Promise.all([getTranslations("AdminIndicators"), getFormatter(), loadIndicators(days)]);
  const names = new Intl.DisplayNames([locale], { type: "language" });
  const percent = (value: number | null) => (value === null ? t("none") : format.number(value / 100, { style: "percent", maximumFractionDigits: 0 })); // hardcode-ok: pourcentage
  const money = (amounts: Money[]) =>
    amounts.length === 0
      ? t("none")
      : format.list(amounts.map(({ currency, amount }) => format.number(amount, { style: "currency", currency, maximumFractionDigits: 4 }))); // hardcode-ok: précision des coûts unitaires
  const count = (value: number) => format.number(value);

  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro")}</p>
      <nav aria-label={t("periodLabel")}>
        <ul className="admin-periods">
          {periods.map((period) => (
            <li key={period}>
              <Link href={{ pathname: "/admin/indicators", query: { days: period } }} aria-current={period === days ? "page" : undefined}>
                {t("period", { days: period })}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-labelledby="kpi-decision" className="admin-kpi">
        <h2 id="kpi-decision">{t("decisionTitle")}</h2>
        <p data-testid="kpi-decision" data-decision={kpi.decision} className={`admin-decision admin-decision--${kpi.decision}`}>
          {t(`decisions.${kpi.decision}`)}
        </p>
        <ul>
          <li>{t("stopRule", { garages: kpi.thresholds.stopMinActiveGarages, requests: kpi.thresholds.stopMinRequests })}</li>
          <li>
            {t("goRule", { garages: kpi.thresholds.goMinActiveGarages, percent: kpi.thresholds.goMinQuickAnswerPercent, hours: kpi.quickAnswerHours })}
          </li>
        </ul>
        <p className="admin-hint">{t("decisionHint")}</p>
      </section>

      <section aria-labelledby="kpi-main" className="admin-kpi">
        <h2 id="kpi-main">{t("mainTitle", { days })}</h2>
        <dl className="details" data-testid="kpi-main">
          <dt>{t("activeGarages", { days: kpi.activeGarageDays })}</dt>
          <dd>{count(kpi.activeGarages)}</dd>
          <dt>{t("requests")}</dt>
          <dd>{t("requestsValue", { total: count(kpi.requests.total), perWeek: format.number(kpi.requests.perWeek, { maximumFractionDigits: 1 }) })}</dd>
          <dt>{t("channels")}</dt>
          <dd>{t("channelsValue", { platform: count(kpi.requests.viaPlatform), garagePage: count(kpi.requests.viaGaragePage) })}</dd>
          <dt>{t("languages")}</dt>
          <dd>
            {kpi.requests.byLanguage.length === 0
              ? t("none")
              : format.list(kpi.requests.byLanguage.map(({ language, count: n }) => t("languageValue", { language: names.of(language) ?? language, count: n })))}
          </dd>
          <dt>{t("responseRate")}</dt>
          <dd>{percent(kpi.responseRatePercent)}</dd>
          <dt>{t("medianDelay")}</dt>
          <dd>
            {kpi.medianFirstQuoteSeconds === null
              ? t("none")
              : t("hours", { hours: format.number(kpi.medianFirstQuoteSeconds / SECONDS_PER_HOUR, { maximumFractionDigits: 1 }) })}
          </dd>
          <dt>{t("quickAnswer", { hours: kpi.quickAnswerHours })}</dt>
          <dd>{percent(kpi.quickAnswerPercent)}</dd>
          <dt>{t("appointmentRate")}</dt>
          <dd>{percent(kpi.appointmentRatePercent)}</dd>
        </dl>
      </section>

      <section aria-labelledby="kpi-costs" className="admin-kpi">
        <h2 id="kpi-costs">{t("costsTitle")}</h2>
        <dl className="details">
          <dt>{t("aiCost")}</dt>
          <dd>{money(kpi.costs.ai)}</dd>
          <dt>{t("aiPerRequest")}</dt>
          <dd>{money(kpi.costs.aiPerRequest)}</dd>
          <dt>{t("smsCount")}</dt>
          <dd>{count(kpi.costs.smsCount)}</dd>
          <dt>{t("smsCost")}</dt>
          <dd>{money(kpi.costs.sms)}</dd>
          <dt>{t("smsPerRequest")}</dt>
          <dd>{money(kpi.costs.smsPerRequest)}</dd>
        </dl>
        <p className="admin-hint">{t("costsHint")}</p>
      </section>

      <section aria-labelledby="kpi-cancellations" className="admin-kpi">
        <h2 id="kpi-cancellations">{t("cancellationsTitle")}</h2>
        {kpi.cancellations.byGarage.length === 0 ? (
          <p>{t("noCancellations")}</p>
        ) : (
          <div className="admin-table__wrapper">
            <table className="admin-table">
              <caption>{t("byGarage")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("garage")}</th>
                  <th scope="col">{t("count")}</th>
                </tr>
              </thead>
              <tbody>
                {kpi.cancellations.byGarage.map((row) => (
                  <tr key={row.garage}>
                    <th scope="row">{row.garage}</th>
                    <td>{count(row.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="admin-table">
              <caption>{t("byReason")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("reason")}</th>
                  <th scope="col">{t("party")}</th>
                  <th scope="col">{t("count")}</th>
                </tr>
              </thead>
              <tbody>
                {kpi.cancellations.byReason.map((row) => (
                  <tr key={`${row.party}-${row.reason}`}>
                    <th scope="row">{t(`cancelReasons.${row.reason as "other"}`)}</th>
                    <td>{t(`parties.${row.party}`)}</td>
                    <td>{count(row.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="kpi-misses" className="admin-kpi">
        <h2 id="kpi-misses">{t("missesTitle")}</h2>
        <p>{t("missesTotal", { count: kpi.misses.total })}</p>
        {kpi.misses.top.length > 0 && (
          <div className="admin-table__wrapper">
            <table className="admin-table">
              <caption>{t("missesTop")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("query")}</th>
                  <th scope="col">{t("count")}</th>
                </tr>
              </thead>
              <tbody>
                {kpi.misses.top.map((row) => (
                  <tr key={row.query}>
                    <th scope="row">{row.query}</th>
                    <td>{count(row.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p>
          <Link href="/admin/misses">{t("missesLink")}</Link>
        </p>
      </section>
    </>
  );
}
