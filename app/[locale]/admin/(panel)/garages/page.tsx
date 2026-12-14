import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { listPendingGarages } from "@/lib/admin/garage-review";
import { requireAdmin } from "@/lib/admin/session";

/** F9 — file des garages à vérifier, les plus anciens d'abord. */
export default async function AdminGaragesPage({ params, searchParams }: PageProps<"/[locale]/admin/garages">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  await requireAdmin(locale);
  const { done } = await searchParams;
  const [t, tg, format, pending] = await Promise.all([getTranslations("AdminGarages"), getTranslations("Garage"), getFormatter(), listPendingGarages()]);

  return (
    <>
      <h1>{t("title")}</h1>
      <p className="lead">{t("intro")}</p>
      {(done === "validated" || done === "rejected") && (
        <p className="notice" role="status" data-testid="review-done">
          {t(`done.${done}`)}
        </p>
      )}
      <p role="status">{t("count", { count: pending.length })}</p>
      {pending.length > 0 && (
        <div className="admin-table__wrapper">
          <table className="admin-table" data-testid="pending-garages">
            <caption className="visually-hidden">{t("caption")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("name")}</th>
                <th scope="col">{t("siret")}</th>
                <th scope="col">{t("reasons")}</th>
                <th scope="col">{t("proof")}</th>
                <th scope="col">{t("createdAt")}</th>
              </tr>
            </thead>
            <tbody>
              {pending.map((garage) => (
                <tr key={garage.id} data-garage={garage.id}>
                  <th scope="row">
                    <Link href={`/admin/garages/${garage.id}`}>{garage.name}</Link>
                  </th>
                  <td>
                    <code dir="ltr">{garage.registryId}</code>
                  </td>
                  <td>{format.list(garage.reviewReasons.map((reason) => tg(`details.reasons.${reason}`)))}</td>
                  <td>{garage.documents > 0 ? t("proofReceived", { count: garage.documents }) : garage.proofRequestedAt ? t("proofRequested") : t("proofNone")}</td>
                  <td>{format.dateTime(garage.createdAt, { dateStyle: "medium" })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
