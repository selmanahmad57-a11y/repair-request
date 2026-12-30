"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { quoteAction, type QuoteState } from "@/app/[locale]/garage/requests/quote-actions";
import { PARTS_AVAILABILITY } from "@/lib/quotes/quote";
import { SubmitButton } from "@/components/SubmitButton";

type ErrorKey =
  | "errors.price.required"
  | "errors.price.invalid"
  | "errors.price.tooHigh"
  | "errors.breakdown.invalid"
  | "errors.breakdown.mismatch"
  | "errors.parts.required"
  | "errors.parts.unavailable"
  | "errors.partsDelay.required"
  | "errors.partsDelay.invalid"
  | "errors.partsDelay.tooLong"
  | "errors.slots.required"
  | "errors.slots.duplicate"
  | "errors.slot.invalid"
  | "errors.slot.tooSoon"
  | "errors.slot.tooLate"
  | "errors.slot.beforeParts"
  | "errors.comment.tooLong";

// Type (et non interface) : passé tel quel comme valeurs des messages.
export type QuoteFormLimits = {
  maxSlots: number;
  priceMax: string;
  partsDelayMaxDays: number;
  commentMaxLength: number;
  minHoursAhead: number;
  maxDaysAhead: number;
  /** Bornes des champs date et heure, en heure locale du pays (« AAAA-MM-JJTHH:MM »). */
  slotMin: string;
  slotMax: string;
};

/** F5 — devis du garage (fonctionne sans JavaScript ; la saisie est réaffichée après une erreur). */
export function QuoteForm({ requestId, currency, limits }: { requestId: string; currency: string; limits: QuoteFormLimits }) {
  const t = useTranslations("GarageQuote");
  const [state, action] = useActionState<QuoteState, FormData>(quoteAction, {});
  const errors = state.errors ?? {};
  const value = (name: string) => state.values?.[name] ?? "";
  const message = (key: string) => t(key as ErrorKey, { ...limits, currency });
  const invalid = (condition: unknown) => Boolean(condition) || undefined;
  const slots = Array.from({ length: limits.maxSlots }, (_, index) => index);

  return (
    <form action={action} className="form" key={JSON.stringify(state.values ?? null)} noValidate data-testid="quote-form">
      <input type="hidden" name="requestId" value={requestId} />
      {(state.errors || state.error) && (
        <p className="field__error" role="alert" data-testid="quote-error">
          {state.error === "closed" ? t("errors.closed") : t("errors.summary")}
        </p>
      )}

      <div className="field">
        <label htmlFor="price">{t("price", { currency })}</label>
        <p id="price-hint" className="field__hint">
          {t("priceHint")}
        </p>
        <input
          id="price"
          name="price"
          type="text"
          inputMode="decimal"
          dir="ltr"
          required
          defaultValue={value("price")}
          aria-invalid={invalid(errors.price)}
          aria-describedby={errors.price ? "price-hint price-error" : "price-hint"}
        />
        {errors.price && (
          <p id="price-error" className="field__error">
            {message(`errors.price.${errors.price}`)}
          </p>
        )}
      </div>

      <fieldset aria-describedby={errors.breakdown ? "breakdown-hint breakdown-error" : "breakdown-hint"}>
        <legend>{t("breakdown")}</legend>
        <p id="breakdown-hint" className="field__hint">
          {t("breakdownHint")}
        </p>
        {(["partsAmount", "laborAmount"] as const).map((name) => (
          <div className="field" key={name}>
            <label htmlFor={name}>{t(name, { currency })}</label>
            <input id={name} name={name} type="text" inputMode="decimal" dir="ltr" defaultValue={value(name)} aria-invalid={invalid(errors.breakdown)} />
          </div>
        ))}
        {errors.breakdown && (
          <p id="breakdown-error" className="field__error">
            {message(`errors.breakdown.${errors.breakdown}`)}
          </p>
        )}
      </fieldset>

      <fieldset aria-describedby={errors.parts ? "parts-error" : undefined}>
        <legend>{t("parts")}</legend>
        <div className="choices">
          {PARTS_AVAILABILITY.map((parts) => (
            <label key={parts} className="choice">
              <input type="radio" name="parts" value={parts} defaultChecked={value("parts") === parts} />
              {t(`partsOptions.${parts}`)}
            </label>
          ))}
        </div>
        {errors.parts && (
          <p id="parts-error" className="field__error">
            {message(`errors.parts.${errors.parts}`)}
          </p>
        )}
        <div className="field">
          <label htmlFor="partsDelay">{t("partsDelay")}</label>
          <p id="partsDelay-hint" className="field__hint">
            {t("partsDelayHint", limits)}
          </p>
          <input
            id="partsDelay"
            name="partsDelay"
            type="number"
            min={0}
            max={limits.partsDelayMaxDays}
            inputMode="numeric"
            defaultValue={value("partsDelay")}
            aria-invalid={invalid(errors.partsDelay)}
            aria-describedby={errors.partsDelay ? "partsDelay-hint partsDelay-error" : "partsDelay-hint"}
          />
          {errors.partsDelay && (
            <p id="partsDelay-error" className="field__error">
              {message(`errors.partsDelay.${errors.partsDelay}`)}
            </p>
          )}
        </div>
      </fieldset>

      <fieldset aria-describedby={errors.slots ? "slots-hint slots-error" : "slots-hint"}>
        <legend>{t("slots", { max: limits.maxSlots })}</legend>
        <p id="slots-hint" className="field__hint">
          {t("slotsHint", limits)}
        </p>
        {slots.map((index) => {
          const error = errors.slot?.[index];
          const id = `slot-${index}`;
          return (
            <div className="field" key={index}>
              <label htmlFor={id}>{t("slot", { number: index + 1 })}</label>
              <input
                id={id}
                name={id}
                type="datetime-local"
                min={limits.slotMin}
                max={limits.slotMax}
                defaultValue={value(id)}
                aria-invalid={invalid(error)}
                aria-describedby={error ? `${id}-error` : undefined}
              />
              {error && (
                <p id={`${id}-error`} className="field__error">
                  {message(`errors.slot.${error}`)}
                </p>
              )}
            </div>
          );
        })}
        {errors.slots && (
          <p id="slots-error" className="field__error">
            {message(`errors.slots.${errors.slots}`)}
          </p>
        )}
      </fieldset>

      <div className="field">
        <label htmlFor="comment">{t("comment")}</label>
        <p id="comment-hint" className="field__hint">
          {t("commentHint")}
        </p>
        <textarea
          id="comment"
          name="comment"
          maxLength={limits.commentMaxLength}
          defaultValue={value("comment")}
          aria-invalid={invalid(errors.comment)}
          aria-describedby={errors.comment ? "comment-hint comment-error" : "comment-hint"}
        />
        {errors.comment && (
          <p id="comment-error" className="field__error">
            {message(`errors.comment.${errors.comment}`)}
          </p>
        )}
      </div>

      <SubmitButton className="button" data-testid="quote-submit">
        {t("submit")}
      </SubmitButton>
    </form>
  );
}
