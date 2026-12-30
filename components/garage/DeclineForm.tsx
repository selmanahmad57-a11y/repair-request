"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { declineAction, type DeclineState } from "@/app/[locale]/garage/requests/quote-actions";
import { DECLINE_REASONS } from "@/lib/quotes/quote";
import { SubmitButton } from "@/components/SubmitButton";

/** F5 — refus de la demande, avec un motif de la liste (traduit pour le client). */
export function DeclineForm({ requestId }: { requestId: string }) {
  const t = useTranslations("GarageQuote");
  const [state, action] = useActionState<DeclineState, FormData>(declineAction, {});
  return (
    <form action={action} className="form" noValidate data-testid="decline-form">
      <input type="hidden" name="requestId" value={requestId} />
      <fieldset aria-describedby={state.error ? "decline-error" : undefined}>
        <legend>{t("declineReason")}</legend>
        <div className="choices">
          {DECLINE_REASONS.map((reason) => (
            <label key={reason} className="choice">
              <input type="radio" name="reason" value={reason} />
              {t(`declineReasons.${reason}`)}
            </label>
          ))}
        </div>
        {state.error && (
          <p id="decline-error" className="field__error" role="alert">
            {t(`errors.${state.error}`)}
          </p>
        )}
      </fieldset>
      <SubmitButton className="button button--secondary" data-testid="decline-submit">
        {t("declineSubmit")}
      </SubmitButton>
    </form>
  );
}
