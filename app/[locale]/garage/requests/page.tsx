import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { requireGarage } from "@/lib/garages/auth";
import { listReceivedRequests } from "@/lib/garages/received-requests";

export async function generateMetadata({ params }: PageProps<"/[locale]/garage/requests">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "GarageRequests" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** F4, F5 — demandes reçues par le garage connecté. */
export default async function ReceivedRequestsPage({ params }: PageProps<"/[locale]/garage/requests">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const garageId = await requireGarage(locale);
  const rows = await listReceivedRequests(garageId);
  const t = await getTranslations("GarageRequests");
  const tj = await getTranslations("Journey");
  const tv = await getTranslations("Vehicle");
  const format = await getFormatter();

  return (
    <>
      <p>
        <Link href="/garage">{t("backToDashboard")}</Link>
      </p>
      <h1>{t("title")}</h1>
      {rows.length === 0 ? (
        <p data-testid="no-requests">{t("empty")}</p>
      ) : (
        <ul className="received-requests" data-testid="received-requests">
          {rows.map((row) => (
            <li key={row.requestId}>
              <Link href={`/garage/requests/${row.requestId}`}>
                {[row.makeName, row.modelName, row.generationName, tv(`energies.${row.energy}`)].filter(Boolean).join(" ")}
              </Link>
              <p>
                {tj(`recipientStatus.${row.status}`)}
                {row.sentAt && <>{tj("separator")}{t("received", { date: format.dateTime(row.sentAt, { dateStyle: "medium", timeStyle: "short" }) })}</>}
                {row.locationLabel && <>{tj("separator")}{row.locationLabel}</>}
                {row.total > 1 && <>{tj("separator")}{tj("coverage", { covered: row.covered.length, total: row.total })}</>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
