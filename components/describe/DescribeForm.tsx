"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { describeIssueAction, type DescribeState } from "@/app/[locale]/request/actions";
import { PhotoPicker } from "./PhotoPicker";
import { VoiceRecorder } from "./VoiceRecorder";
import { SubmitButton } from "@/components/SubmitButton";

export interface DescribeLimits {
  minLength: number;
  maxLength: number;
  photosMax: number;
  photoMaxDimension: number;
  photoQuality: number;
  voiceMaxSeconds: number;
  voiceMaxBytes: number;
}

interface Props {
  token: string;
  limits: DescribeLimits;
}

/**
 * F3 — description libre : texte, message vocal, photos (combinables). Fonctionne sans JavaScript (champs de fichier
 * simples) ; le texte est réaffiché après une erreur, les fichiers sont à choisir de nouveau.
 */
export function DescribeForm({ token, limits }: Props) {
  const t = useTranslations("Describe");
  const [state, action, pending] = useActionState<DescribeState, FormData>(describeIssueAction, {});
  const [preparing, setPreparing] = useState(false);
  const error = state.error;
  const textError = error === "tooShort" || error === "tooLong";
  const messageArgs = {
    minutes: state.retryMinutes ?? 0,
    min: limits.minLength,
    max: limits.maxLength,
    photos: limits.photosMax,
    seconds: limits.voiceMaxSeconds,
  };

  return (
    <form action={action} className="form" aria-busy={pending || undefined}>
      <input type="hidden" name="token" value={token} />
      <div className="field">
        <label htmlFor="description">{t("label")}</label>
        <p id="description-hint" className="field__hint">
          {t("hint", { min: limits.minLength, max: limits.maxLength })} {t("privacyHint")}
        </p>
        <textarea
          id="description"
          name="description"
          maxLength={limits.maxLength}
          defaultValue={state.description}
          aria-invalid={textError || undefined}
          aria-describedby={textError ? "description-hint describe-error" : "description-hint"}
          data-testid="describe-input"
        />
      </div>
      {/* Recréés après chaque envoi : le formulaire est vidé, les aperçus aussi. */}
      <VoiceRecorder key={`voice-${state.attempt ?? 0}`} maxSeconds={limits.voiceMaxSeconds} maxBytes={limits.voiceMaxBytes} />
      <PhotoPicker
        key={`photos-${state.attempt ?? 0}`}
        max={limits.photosMax}
        maxDimension={limits.photoMaxDimension}
        quality={limits.photoQuality}
        onBusyChange={setPreparing}
      />
      {error && (
        <p id="describe-error" className="field__error" role="alert" data-testid="describe-error">
          {t(`errors.${error}`, messageArgs)}
        </p>
      )}
      <SubmitButton className="button" disabled={preparing} pendingLabel={t("pending")} data-testid="describe-submit">
        {preparing ? t("photos.processing") : t("submit")}
      </SubmitButton>
    </form>
  );
}
