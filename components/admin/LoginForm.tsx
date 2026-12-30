"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { loginAction, type LoginState } from "@/app/[locale]/admin/actions";
import { SubmitButton } from "@/components/SubmitButton";

/** Connexion à l'administration. Fonctionne aussi sans JavaScript (action serveur). */
export function LoginForm() {
  const t = useTranslations("Admin.login");
  const [state, action] = useActionState<LoginState, FormData>(loginAction, {});
  return (
    <form action={action} className="form">
      {state.error && (
        <p id="login-error" className="field__error" role="alert">
          {state.error === "rateLimited" ? t("rateLimited", { minutes: state.retryMinutes ?? 0 }) : t("invalid")}
        </p>
      )}
      <div className="field">
        <label htmlFor="email">{t("email")}</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          dir="ltr"
          required
          defaultValue={state.email}
          aria-describedby={state.error ? "login-error" : undefined}
        />
      </div>
      <div className="field">
        <label htmlFor="password">{t("password")}</label>
        <input id="password" name="password" type="password" autoComplete="current-password" dir="ltr" required />
      </div>
      <SubmitButton className="button">
        {t("submit")}
      </SubmitButton>
    </form>
  );
}
