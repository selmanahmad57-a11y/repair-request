"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Link } from "@/i18n/navigation";
import { sendRequestAction, type ContactState } from "@/app/[locale]/request/journey-actions";
import { emailRequired, type ContactField, type ContactOptions } from "@/lib/requests/journey";
import { SubmitButton } from "@/components/SubmitButton";

type ErrorKey =
  | "errors.name.required"
  | "errors.name.tooLong"
  | "errors.contact.required"
  | "errors.email.invalid"
  | "errors.email.required"
  | "errors.phone.invalid"
  | "errors.availability.tooLong"
  | "errors.terms.required";

/** F4, étape 4 — coordonnées et envoi (fonctionne sans JavaScript ; la saisie est réaffichée après une erreur). */
export function ContactForm({
  token,
  limits,
  channels,
}: {
  token: string;
  limits: { name: number; availability: number };
  /** Canaux actifs : sans SMS ni WhatsApp, l'e-mail est obligatoire ; sans WhatsApp, pas de case d'accord. */
  channels: ContactOptions["channels"];
}) {
  const t = useTranslations("Journey.contact");
  const emailOnly = emailRequired(channels);
  const [state, action] = useActionState<ContactState, FormData>(sendRequestAction, {});
  const errors = state.errors ?? {};
  const value = (name: string) => state.values?.[name] ?? "";
  const describedBy = (field: ContactField, hint?: string) =>
    [hint, errors[field] && `${field}-error`].filter(Boolean).join(" ") || undefined;
  const error = (field: ContactField) =>
    errors[field] && (
      <p id={`${field}-error`} className="field__error">
        {t(`errors.${field}.${errors[field]}` as ErrorKey, limits)}
      </p>
    );

  return (
    <form action={action} className="form" key={JSON.stringify(state.values ?? null)} noValidate>
      <input type="hidden" name="token" value={token} />
      {(state.errors || state.error) && (
        <p className="field__error" role="alert" data-testid="contact-error">
          {state.error === "rateLimited"
            ? t("errors.rateLimited", { minutes: state.retryMinutes ?? 0 })
            : state.error === "selectionChanged"
              ? t("errors.selectionChanged")
              : t("errors.summary")}
        </p>
      )}
      <div className="field">
        <label htmlFor="name">{t("name")}</label>
        <input id="name" name="name" type="text" autoComplete="name" maxLength={limits.name} defaultValue={value("name")} required aria-invalid={Boolean(errors.name) || undefined} aria-describedby={describedBy("name")} />
        {error("name")}
      </div>
      <fieldset aria-describedby={describedBy("contact", "contact-hint")}>
        <legend>{t("contactLegend")}</legend>
        <p id="contact-hint" className="field__hint">
          {emailOnly ? t("contactHintEmail") : t("contactHint")}
        </p>
        {error("contact")}
        <div className="field">
          <label htmlFor="email">{t("email")}</label>
          <input id="email" name="email" type="email" autoComplete="email" inputMode="email" dir="ltr" defaultValue={value("email")} required={emailOnly} aria-invalid={Boolean(errors.email) || undefined} aria-describedby={describedBy("email")} />
          {error("email")}
        </div>
        <div className="field">
          <label htmlFor="phone">{t("phone")}</label>
          <p id="phone-hint" className="field__hint">
            {t("phoneHint")}
          </p>
          <input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" dir="ltr" defaultValue={value("phone")} aria-invalid={Boolean(errors.phone) || undefined} aria-describedby={describedBy("phone", "phone-hint")} />
          {error("phone")}
        </div>
        {channels.whatsapp && (
          <div className="choice-inline">
            <input id="whatsapp" name="whatsapp" type="checkbox" />
            <label htmlFor="whatsapp">{t("whatsapp")}</label>
          </div>
        )}
      </fieldset>
      <div className="field">
        <label htmlFor="availability">{t("availability")}</label>
        <p id="availability-hint" className="field__hint">
          {t("availabilityHint")}
        </p>
        <textarea id="availability" name="availability" maxLength={limits.availability} defaultValue={value("availability")} aria-invalid={Boolean(errors.availability) || undefined} aria-describedby={describedBy("availability", "availability-hint")} />
        {error("availability")}
      </div>
      <div className="choice-inline">
        <input id="terms" name="terms" type="checkbox" required aria-invalid={Boolean(errors.terms) || undefined} aria-describedby={describedBy("terms")} />
        <label htmlFor="terms">{t("terms")}</label>
      </div>
      {error("terms")}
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
      <div className="step-bar">
        <SubmitButton className="button step-bar__submit" data-testid="send-request">
          {t("submit")}
        </SubmitButton>
      </div>
    </form>
  );
}
