import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { logoutGarageAction } from "@/app/[locale]/garage/actions";
import { SharePanel } from "@/components/garage/SharePanel";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { requireGarage } from "@/lib/garages/auth";
import { missingProfileParts } from "@/lib/garages/completeness";
import { getGarageProfile } from "@/lib/garages/profile-repository";
import { getGarage } from "@/lib/garages/repository";
import { publicGarageUrl, qrCodeDataUrl } from "@/lib/garages/share";

/** F8 — espace garage : profil à compléter (ce qui manque), statut, profil, localisation de l'adresse, page publique (lien et QR code). */
export default async function GarageDashboardPage({ params }: PageProps<"/[locale]/garage">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const garageId = await requireGarage(locale);
  const [garage, profile] = await Promise.all([getGarage(garageId), getGarageProfile(garageId)]);
  if (!garage) notFound();
  // Profil incomplet : jamais proposé aux automobilistes, page publique masquée (lib/garages/completeness.ts).
  const missing = missingProfileParts({ ...profile, hoursCount: profile.hours.length });
  const t = await getTranslations("Garage");
  const status = garage.status === "validated" ? "validated" : "pending_review";
  // Page publique visible pour un garage validé au profil complet.
  const publicUrl = garage.status === "validated" && missing.length === 0 ? publicGarageUrl(garage.slug) : null;
  return (
    <>
      <h1>{garage.name}</h1>
      {missing.length > 0 && (
        <section className="notice" aria-labelledby="incomplete-title" data-testid="profile-incomplete">
          <h2 id="incomplete-title">{t("dashboard.incomplete")}</h2>
          <p>{t("dashboard.incompleteIntro")}</p>
          <ul data-testid="profile-missing">
            {missing.map((part) => (
              <li key={part}>{t(`dashboard.missing.${part}`)}</li>
            ))}
          </ul>
          <p>
            <Link href="/garage/profile" className="button">
              {t("dashboard.completeProfile")}
            </Link>
          </p>
        </section>
      )}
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
      <p>
        <Link href="/garage/requests" className="button" data-testid="received-requests-link">
          {t("dashboard.receivedRequests")}
        </Link>
      </p>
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
          <p data-testid="public-page-pending">
            {garage.status === "validated" ? t("dashboard.publicIncomplete") : t("dashboard.publicPending")}
          </p>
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
