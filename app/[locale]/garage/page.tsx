import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { logoutGarageAction } from "@/app/[locale]/garage/actions";
import type { Locale } from "@/i18n/locales.generated";
import { requireGarage } from "@/lib/garages/auth";
import { getGarage } from "@/lib/garages/repository";

/** F8 — espace garage (tableau de bord minimal en S8 ; profil et page publique en S9). */
export default async function GarageDashboardPage({ params }: PageProps<"/[locale]/garage">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const garage = await getGarage(await requireGarage(locale));
  if (!garage) notFound();
  const t = await getTranslations("Garage");
  const status = garage.status === "validated" ? "validated" : "pending_review";
  return (
    <>
      <h1>{garage.name}</h1>
      <p dir="auto">{t("dashboard.siret", { siret: garage.registryId })}</p>
      <p>{t("dashboard.address", { address: garage.address })}</p>
      <section aria-labelledby="status-title">
        <h2 id="status-title">{t("dashboard.statusTitle")}</h2>
        <p data-testid="garage-status">{t(`dashboard.status.${status}`)}</p>
        {garage.reviewReasons.length > 0 && (
          <>
            <p>{t("dashboard.reasonsIntro")}</p>
            <ul data-testid="review-reasons">
              {garage.reviewReasons.map((reason) => (
                <li key={reason}>{t(`details.reasons.${reason}`)}</li>
              ))}
            </ul>
          </>
        )}
      </section>
      <p>{t("dashboard.next")}</p>
      <form action={logoutGarageAction}>
        <button type="submit" className="button button--secondary">
          {t("dashboard.logout")}
        </button>
      </form>
    </>
  );
}
