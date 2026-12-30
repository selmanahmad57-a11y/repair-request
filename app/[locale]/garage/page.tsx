import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { logoutEverywhereGarageAction, logoutGarageAction } from "@/app/[locale]/garage/actions";
import { uploadProofAction } from "@/app/[locale]/garage/proof-actions";
import { getConfig } from "@/lib/config";
import { listProofs } from "@/lib/garages/proof";
import { SharePanel } from "@/components/garage/SharePanel";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { requireGarage } from "@/lib/garages/auth";
import { missingProfileParts } from "@/lib/garages/completeness";
import { getGarageProfile } from "@/lib/garages/profile-repository";
import { getGarage } from "@/lib/garages/repository";
import { publicGarageUrl, qrCodeDataUrl } from "@/lib/garages/share";
import { SubmitButton } from "@/components/SubmitButton";

/** F8 — espace garage : profil à compléter (ce qui manque), statut, profil, localisation de l'adresse, page publique (lien et QR code). */
export default async function GarageDashboardPage({ params, searchParams }: PageProps<"/[locale]/garage">) {
  const { locale } = await params;
  const { proof: proofResult } = await searchParams;
  setRequestLocale(locale as Locale);
  const garageId = await requireGarage(locale);
  const [garage, profile] = await Promise.all([getGarage(garageId), getGarageProfile(garageId)]);
  if (!garage) notFound();
  // Profil incomplet : jamais proposé aux automobilistes, page publique masquée (lib/garages/completeness.ts).
  const missing = missingProfileParts({ ...profile, hoursCount: profile.hours.length });
  const t = await getTranslations("Garage");
  const tp = await getTranslations("GarageProof");
  const proofRequested = garage.status === "pending_review" && garage.proofRequestedAt !== null;
  const [proofs, proofMaxBytes] = proofRequested
    ? await Promise.all([listProofs(garageId), getConfig().getSetting("garage.proof_max_bytes")])
    : [[], 0];
  // hardcode-ok: octets par mégaoctet (affichage de la taille maximale)
  const proofMaxMb = Math.round(proofMaxBytes / 1_048_576);
  const proofMessage = ["sent", "required", "tooLarge", "unsupported", "closed"].includes(String(proofResult)) ? (proofResult as "sent" | "required" | "tooLarge" | "unsupported" | "closed") : null;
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
        {proofRequested && (
          <div className="notice" data-testid="proof-request">
            <h3>{tp("title")}</h3>
            <p>{tp("intro")}</p>
            {proofs.length > 0 && <p data-testid="proof-count">{tp("received", { count: proofs.length })}</p>}
            {proofMessage && (
              <p className={proofMessage === "sent" ? undefined : "field__error"} role={proofMessage === "sent" ? "status" : "alert"} data-testid="proof-result">
                {tp(`results.${proofMessage}`, { max: proofMaxMb })}
              </p>
            )}
            <form action={uploadProofAction} className="form">
              <div className="field">
                <label htmlFor="proof">{tp("label")}</label>
                <p id="proof-hint" className="field__hint">
                  {tp("hint", { max: proofMaxMb })}
                </p>
                <input id="proof" name="proof" type="file" accept="application/pdf,image/jpeg,image/png" aria-describedby="proof-hint" />
              </div>
              <SubmitButton className="button" data-testid="proof-submit">
                {tp("submit")}
              </SubmitButton>
            </form>
          </div>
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
      <section aria-labelledby="sessions-title" className="garage-sessions">
        <h2 id="sessions-title">{t("dashboard.sessionsTitle")}</h2>
        <form action={logoutGarageAction}>
          <SubmitButton className="button button--secondary">
            {t("dashboard.logout")}
          </SubmitButton>
        </form>
        <p id="logout-everywhere-hint">{t("dashboard.logoutEverywhereHint")}</p>
        <form action={logoutEverywhereGarageAction}>
          <SubmitButton className="button button--secondary" aria-describedby="logout-everywhere-hint">
            {t("dashboard.logoutEverywhere")}
          </SubmitButton>
        </form>
      </section>
    </>
  );
}
