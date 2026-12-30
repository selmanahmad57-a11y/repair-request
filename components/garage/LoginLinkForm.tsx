"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { requestLoginLinkAction, type LoginLinkState } from "@/app/[locale]/garage/actions";
import { SubmitButton } from "@/components/SubmitButton";

/** Demande d'un lien de connexion par e-mail. Fonctionne aussi sans JavaScript. */
export function LoginLinkForm() {
  const t = useTranslations("Garage.login");
  const [state, action] = useActionState<LoginLinkState, FormData>(requestLoginLinkAction, {});
  return (
    <form action={action} className="form">
      <div className="field">
        <label htmlFor="email">{t("email")}</label>
        <input
          id="email"
          name="email"
          type="email"
          dir="ltr"
          required
          autoComplete="email"
          defaultValue={state.email}
          aria-invalid={state.error === "invalidEmail" || undefined}
          aria-describedby={state.error ? "email-error" : undefined}
        />
        {state.error && (
          <p id="email-error" className="field__error" role="alert">
            {t(state.error, { minutes: state.retryMinutes ?? 0 })}
          </p>
        )}
      </div>
      <SubmitButton className="button">
        {t("submit")}
      </SubmitButton>
    </form>
  );
}
