import { getTranslations } from "next-intl/server";
import { CANCEL_REASONS_BY_PARTY, type Party } from "@/lib/appointments/appointment";
import { SubmitButton } from "@/components/SubmitButton";

/**
 * F6 — annulation d'un rendez-vous avec un motif (liste propre à chaque partie). Formulaire sans JavaScript : l'erreur
 * revient par l'adresse (?cancel=…).
 */
export async function CancelForm({
  action,
  hidden,
  party,
  error,
}: {
  action: (form: FormData) => Promise<void>;
  hidden: Record<string, string>;
  party: Party;
  error: "reasonRequired" | "closed" | null;
}) {
  const t = await getTranslations("Appointments");
  return (
    <form action={action} className="form" noValidate data-testid="cancel-form">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <fieldset aria-describedby={error ? "cancel-error" : undefined}>
        <legend>{t("cancelLegend")}</legend>
        <div className="choices">
          {CANCEL_REASONS_BY_PARTY[party].map((reason) => (
            <label key={reason} className="choice">
              <input type="radio" name="reason" value={reason} />
              {t(`cancelReasons.${reason}`)}
            </label>
          ))}
        </div>
        {error && (
          <p id="cancel-error" className="field__error" role="alert">
            {t(`cancelErrors.${error}`)}
          </p>
        )}
      </fieldset>
      <SubmitButton className="button button--secondary" data-testid="cancel-submit">
        {t("cancelSubmit")}
      </SubmitButton>
    </form>
  );
}
