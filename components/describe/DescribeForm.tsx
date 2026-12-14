"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { describeIssueAction, type DescribeState } from "@/app/[locale]/request/actions";

interface Props {
  token: string;
  minLength: number;
  maxLength: number;
}

/** F3 — description libre par texte. Fonctionne sans JavaScript ; la saisie est réaffichée après une erreur. */
export function DescribeForm({ token, minLength, maxLength }: Props) {
  const t = useTranslations("Describe");
  const [state, action, pending] = useActionState<DescribeState, FormData>(describeIssueAction, {});
  const error = state.error;

  return (
    <form action={action} className="form" aria-busy={pending || undefined}>
      <input type="hidden" name="token" value={token} />
      <div className="field">
        <label htmlFor="description">{t("label")}</label>
        <p id="description-hint" className="field__hint">
          {t("hint", { min: minLength, max: maxLength })} {t("privacyHint")}
        </p>
        <textarea
          id="description"
          name="description"
          maxLength={maxLength}
          defaultValue={state.description}
          aria-invalid={error === "tooShort" || error === "tooLong" || undefined}
          aria-describedby={error ? "description-hint description-error" : "description-hint"}
          data-testid="describe-input"
        />
        {error && (
          <p id="description-error" className="field__error" role="alert" data-testid="describe-error">
            {t(`errors.${error}`, { minutes: state.retryMinutes ?? 0, min: minLength, max: maxLength })}
          </p>
        )}
      </div>
      <button type="submit" className="button" disabled={pending} data-testid="describe-submit">
        {pending ? t("pending") : t("submit")}
      </button>
    </form>
  );
}
