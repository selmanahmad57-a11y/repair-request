"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Link } from "@/i18n/navigation";
import { signupAction, type SignupField, type SignupState } from "@/app/[locale]/garage/actions";
import { SubmitButton } from "@/components/SubmitButton";

interface Props {
  siret: string;
  defaultName: string;
  /** Vrai si le SIRET n'est pas dans le registre public : l'adresse est saisie par le garage. */
  manualAddress: boolean;
  textMaxLength: number;
}

/** Étape 2 de l'inscription : nom affiché, e-mail, (adresse), conditions. Fonctionne aussi sans JavaScript. */
export function SignupForm({ siret, defaultName, manualAddress, textMaxLength }: Props) {
  const t = useTranslations("Garage.details");
  const [state, action] = useActionState<SignupState, FormData>(signupAction, {});
  const errors = state.fieldErrors ?? {};
  const value = (name: string, fallback = "") => state.values?.[name] ?? fallback;

  const errorFor = (name: SignupField) => {
    const code = errors[name];
    if (!code) return null;
    return (
      <p id={`${name}-error`} className="field__error">
        {name === "terms" ? t("errors.termsRequired") : t(`errors.${code}`)}
      </p>
    );
  };
  const described = (name: SignupField, hint?: string) =>
    [hint, errors[name] ? `${name}-error` : null].filter(Boolean).join(" ") || undefined;

  const textField = (name: SignupField, label: string, options: { hint?: string; autoComplete?: string; fallback?: string } = {}) => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {options.hint && (
        <p id={`${name}-hint`} className="field__hint">
          {options.hint}
        </p>
      )}
      <input
        id={name}
        name={name}
        type="text"
        required
        maxLength={textMaxLength}
        autoComplete={options.autoComplete}
        defaultValue={value(name, options.fallback)}
        aria-invalid={Boolean(errors[name]) || undefined}
        aria-describedby={described(name, options.hint ? `${name}-hint` : undefined)}
      />
      {errorFor(name)}
    </div>
  );

  return (
    <form action={action} className="form" key={JSON.stringify(state.values ?? {})}>
      <input type="hidden" name="siret" value={siret} />
      {(state.error || Object.keys(errors).length > 0) && (
        <p className="field__error" role="alert">
          {state.error ? t(`errors.${state.error}`, { minutes: state.retryMinutes ?? 0 }) : t("errors.summary")}
        </p>
      )}
      {manualAddress && (
        <fieldset>
          <legend>{t("manualLegend")}</legend>
          {textField("address", t("street"), { autoComplete: "street-address" })}
          {textField("postalCode", t("postalCode"), { autoComplete: "postal-code" })}
          {textField("city", t("city"), { autoComplete: "address-level2" })}
        </fieldset>
      )}
      <fieldset>
        <legend>{t("accountLegend")}</legend>
        {textField("name", t("name"), { hint: t("nameHint"), autoComplete: "organization", fallback: defaultName })}
        <div className="field">
          <label htmlFor="email">{t("email")}</label>
          <p id="email-hint" className="field__hint">
            {t("emailHint")}
          </p>
          <input
            id="email"
            name="email"
            type="email"
            dir="ltr"
            required
            autoComplete="email"
            defaultValue={value("email")}
            aria-invalid={Boolean(errors.email) || undefined}
            aria-describedby={described("email", "email-hint")}
          />
          {errorFor("email")}
        </div>
      </fieldset>
      <div className="field">
        <div className="choice-inline">
          <input
            id="terms"
            name="terms"
            type="checkbox"
            required
            aria-invalid={Boolean(errors.terms) || undefined}
            aria-describedby={described("terms")}
          />
          <label htmlFor="terms">{t("terms")}</label>
        </div>
        {errorFor("terms")}
        <ul className="field__hint legal-links">
          <li>
            <Link href="/terms" target="_blank" rel="noopener">
              {t("termsLink")}
            </Link>
          </li>
          <li>
            <Link href="/privacy" target="_blank" rel="noopener">
              {t("privacyLink")}
            </Link>
          </li>
        </ul>
      </div>
      <SubmitButton className="button">
        {t("submit")}
      </SubmitButton>
    </form>
  );
}
