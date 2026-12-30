"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { lookupSiretAction, type LookupState } from "@/app/[locale]/garage/actions";
import { SubmitButton } from "@/components/SubmitButton";

/** Étape 1 de l'inscription : SIRET. Fonctionne aussi sans JavaScript. */
export function SiretForm({ defaultSiret }: { defaultSiret?: string }) {
  const t = useTranslations("Garage.signup");
  const [state, action] = useActionState<LookupState, FormData>(lookupSiretAction, {});
  return (
    <form action={action} className="form">
      <div className="field">
        <label htmlFor="siret">{t("siret")}</label>
        <p id="siret-hint" className="field__hint">
          {t("siretHint")}
        </p>
        <input
          id="siret"
          name="siret"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          dir="ltr"
          required
          defaultValue={state.siret ?? defaultSiret}
          aria-invalid={state.error === "invalidSiret" || undefined}
          aria-describedby={state.error ? "siret-hint siret-error" : "siret-hint"}
        />
        {state.error && (
          <p id="siret-error" className="field__error" role="alert">
            {t(`errors.${state.error}`, { minutes: state.retryMinutes ?? 0 })}
          </p>
        )}
      </div>
      <SubmitButton className="button">
        {t("submit")}
      </SubmitButton>
    </form>
  );
}
