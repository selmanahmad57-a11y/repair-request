import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales.generated";
import { getGarageForReview } from "@/lib/admin/garage-review";
import { REJECTION_REASONS } from "@/lib/admin/rejection";
import { requireAdmin } from "@/lib/admin/session";
import { listProofs } from "@/lib/garages/proof";
import { reviewGarageAction } from "../actions";
import { SubmitButton } from "@/components/SubmitButton";

/** F9 — vérification d'un garage : données du registre, motifs, justificatifs ; validation, refus, demande de justificatif. */
export default async function AdminGaragePage({ params, searchParams }: PageProps<"/[locale]/admin/garages/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale as Locale);
  await requireAdmin(locale);
  if (!/^\d+$/.test(id)) notFound();
  const garage = await getGarageForReview(Number(id));
  if (!garage) notFound();
  const { done, error } = await searchParams;
  const [t, tg, format, proofs] = await Promise.all([getTranslations("AdminGarages"), getTranslations("Garage"), getFormatter(), listProofs(garage.id)]);
  const pending = garage.status === "pending_review";

  return (
    <>
      <p>
        <Link href="/admin/garages">{t("back")}</Link>
      </p>
      <h1>{garage.name}</h1>
      {(done === "proof" || done === "closed") && (
        <p className="notice" role="status" data-testid="review-notice">
          {t(`done.${done}`)}
        </p>
      )}
      <dl className="details" data-testid="garage-review">
        <dt>{t("status")}</dt>
        <dd data-testid="review-status">{t(`statuses.${garage.status}`)}</dd>
        <dt>{t("siret")}</dt>
        <dd>
          <code dir="ltr">{garage.registryId}</code>
        </dd>
        <dt>{t("activityCodes")}</dt>
        <dd dir="ltr">{garage.activityCodes.join(", ") || t("none")}</dd>
        <dt>{t("address")}</dt>
        <dd>{[garage.address, [garage.postalCode, garage.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</dd>
        <dt>{t("source")}</dt>
        <dd>{garage.fromRegistry ? t("fromRegistry") : t("declared")}</dd>
        <dt>{t("email")}</dt>
        <dd dir="ltr">{garage.email}</dd>
        <dt>{t("reasons")}</dt>
        <dd>
          <ul>
            {garage.reviewReasons.map((reason) => (
              <li key={reason}>{tg(`details.reasons.${reason}`)}</li>
            ))}
          </ul>
        </dd>
        <dt>{t("proof")}</dt>
        <dd>
          {proofs.length === 0 ? (
            <p>{garage.proofRequestedAt ? t("proofRequestedOn", { date: format.dateTime(garage.proofRequestedAt, { dateStyle: "medium", timeStyle: "short" }) }) : t("proofNone")}</p>
          ) : (
            <ul data-testid="proofs">
              {proofs.map((proof, index) => (
                <li key={proof.id}>
                  <a href={`/${locale}/admin/garages/${garage.id}/documents/${proof.id}`} target="_blank" rel="noreferrer">
                    {t("proofLink", { number: index + 1, date: format.dateTime(proof.createdAt, { dateStyle: "medium", timeStyle: "short" }) })}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </dd>
      </dl>

      {pending && (
        <section aria-labelledby="decision-title">
          <h2 id="decision-title">{t("decisionTitle")}</h2>
          <div className="admin-actions">
            <form action={reviewGarageAction}>
              <input type="hidden" name="garageId" value={garage.id} />
              <input type="hidden" name="decision" value="validate" />
              <SubmitButton className="button" data-testid="validate-garage">
                {t("validate")}
              </SubmitButton>
            </form>
            <form action={reviewGarageAction}>
              <input type="hidden" name="garageId" value={garage.id} />
              <input type="hidden" name="decision" value="proof" />
              <SubmitButton className="button button--secondary" data-testid="request-proof">
                {garage.proofRequestedAt ? t("requestProofAgain") : t("requestProof")}
              </SubmitButton>
            </form>
          </div>
          <form action={reviewGarageAction} className="form" noValidate data-testid="reject-form">
            <input type="hidden" name="garageId" value={garage.id} />
            <input type="hidden" name="decision" value="reject" />
            <fieldset aria-describedby={error === "reasonRequired" ? "reject-error" : undefined}>
              <legend>{t("rejectLegend")}</legend>
              <div className="choices">
                {REJECTION_REASONS.map((reason) => (
                  <label key={reason} className="choice">
                    <input type="radio" name="reason" value={reason} />
                    {t(`rejectionReasons.${reason}`)}
                  </label>
                ))}
              </div>
              {error === "reasonRequired" && (
                <p id="reject-error" className="field__error" role="alert">
                  {t("reasonRequired")}
                </p>
              )}
            </fieldset>
            <SubmitButton className="button button--secondary" data-testid="reject-garage">
              {t("reject")}
            </SubmitButton>
          </form>
        </section>
      )}
      {!pending && garage.rejectionReason && <p data-testid="rejection-reason">{t(`rejectionReasons.${garage.rejectionReason}`)}</p>}
    </>
  );
}
