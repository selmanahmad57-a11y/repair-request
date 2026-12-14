import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { logoutGarageAction } from "@/app/[locale]/garage/actions";
import { SharePanel } from "@/components/garage/SharePanel";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { requireGarage } from "@/lib/garages/auth";
import { getGarage } from "@/lib/garages/repository";
import { publicGarageUrl, qrCodeDataUrl } from "@/lib/garages/share";

/** F8 — espace garage : statut, profil, localisation de l'adresse, page publique (lien et QR code). */
export default async function GarageDashboardPage({ params }: PageProps<"/[locale]/garage">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const garage = await getGarage(await requireGarage(locale));
  if (!garage) notFound();
  const t = await getTranslations("Garage");
  const status = garage.status === "validated" ? "validated" : "pending_review";
  // Seuls les garages validés ont une page publique visible.
  const publicUrl = garage.status === "validated" ? publicGarageUrl(garage.slug) : null;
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
      <section aria-labelledby="profile-title">
        <h2 id="profile-title">{t("dashboard.profileTitle")}</h2>
        <p>{t("dashboard.profileText")}</p>
        <p data-testid="garage-location">{t(`dashboard.location.${garage.locationSource ?? "none"}`)}</p>
        <p>
          <Link href="/garage/profile" className="button">
            {t("dashboard.editProfile")}
          </Link>
        </p>
      </section>
      <section aria-labelledby="public-title">
        <h2 id="public-title">{t("dashboard.publicTitle")}</h2>
        {publicUrl ? (
          <>
            <p>{t("dashboard.publicText")}</p>
            <p>
              <Link href={`/garages/${garage.slug}`} data-testid="public-page-link">
                {t("dashboard.viewPublic")}
              </Link>
            </p>
            <SharePanel
              url={publicUrl}
              qrDataUrl={await qrCodeDataUrl(publicUrl)}
              qrFileName={`qr-${garage.slug}.svg`}
              garageName={garage.name}
            />
          </>
        ) : (
          <p data-testid="public-page-pending">{t("dashboard.publicPending")}</p>
        )}
      </section>
      <form action={logoutGarageAction}>
        <button type="submit" className="button button--secondary">
          {t("dashboard.logout")}
        </button>
      </form>
    </>
  );
}
