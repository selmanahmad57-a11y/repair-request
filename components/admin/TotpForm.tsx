"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { totpAction, type TotpState } from "@/app/[locale]/admin/actions";
import { SubmitButton } from "@/components/SubmitButton";

/** Saisie du code de l'application d'authentification. Fonctionne aussi sans JavaScript (action serveur). */
export function TotpForm({ digits, seconds }: { digits: number; seconds: number }) {
  const t = useTranslations("Admin.totp");
  const [state, action] = useActionState<TotpState, FormData>(totpAction, {});
  return (
    <form action={action} className="form">
      {state.error && (
        <p id="totp-error" className="field__error" role="alert">
          {state.error === "rateLimited" ? t("rateLimited", { minutes: state.retryMinutes ?? 0 }) : t("invalid")}
        </p>
      )}
      <div className="field">
        <label htmlFor="code">{t("code", { digits })}</label>
        <p id="code-hint" className="field__hint">
          {t("codeHint", { seconds })}
        </p>
        <input
          id="code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          dir="ltr"
          required
          aria-invalid={Boolean(state.error) || undefined}
          aria-describedby={state.error ? "code-hint totp-error" : "code-hint"}
        />
      </div>
      <SubmitButton className="button">
        {t("submit")}
      </SubmitButton>
    </form>
  );
}
