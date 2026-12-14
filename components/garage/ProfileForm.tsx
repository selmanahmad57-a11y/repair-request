"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { saveProfileAction, type ProfileState } from "@/app/[locale]/garage/actions";
import { hoursFieldName, intervalsOf, SLOTS, type OpeningInterval, type Weekday } from "@/lib/garages/profile";

interface Props {
  weekdays: { weekday: Weekday; name: string }[];
  systems: { id: number; label: string; items: { id: number; label: string }[] }[];
  languages: { code: string; name: string }[];
  radius: { min: number; max: number };
  initial: { hours: OpeningInterval[]; serviceIds: number[]; languages: string[]; radiusKm: number };
}

/** Formulaire du profil (fonctionne sans JavaScript). Après une erreur, la saisie est réaffichée. */
export function ProfileForm({ weekdays, systems, languages, radius, initial }: Props) {
  const t = useTranslations("Garage.profile");
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveProfileAction, {});
  const submitted = state.values;

  const hoursValue = (weekday: Weekday, slot: (typeof SLOTS)[number], edge: "open" | "close") => {
    if (submitted) return submitted.fields[hoursFieldName(weekday, slot, edge)] ?? "";
    const interval = intervalsOf(initial.hours, weekday).find((candidate) => candidate.slot === slot);
    return interval ? (edge === "open" ? interval.opensAt : interval.closesAt) : "";
  };
  const services = new Set(submitted ? submitted.services.map(Number) : initial.serviceIds);
  const spoken = new Set(submitted ? submitted.languages : initial.languages);
  const radiusValue = submitted ? (submitted.fields.radiusKm ?? "") : String(initial.radiusKm);
  const hoursErrors = state.errors?.hours ?? {};

  return (
    <form action={action} className="form" key={JSON.stringify(submitted ?? null)} noValidate>
      {state.errors && (
        <p className="field__error" role="alert">
          {t("errors.summary")}
        </p>
      )}

      <fieldset>
        <legend>{t("hours.legend")}</legend>
        <p className="field__hint" id="hours-hint">
          {t("hours.hint")}
        </p>
        {weekdays.map(({ weekday, name }) => {
          const error = hoursErrors[weekday];
          return (
            <fieldset key={weekday} className="hours-day" aria-describedby={error ? `hours-${weekday}-error` : "hours-hint"}>
              <legend>{name}</legend>
              {SLOTS.map((slot) => (
                <div key={slot} className="hours-day__slot">
                  <span aria-hidden="true">{t(`hours.slot${slot}`)}</span>
                  {(["open", "close"] as const).map((edge) => {
                    const id = hoursFieldName(weekday, slot, edge);
                    return (
                      <span key={edge} className="hours-day__time">
                        <label htmlFor={id}>
                          <span aria-hidden="true">{t(`hours.${edge}Short`)}</span>
                          <span className="visually-hidden">{t(`hours.${edge}Label`, { day: name, slot })}</span>
                        </label>
                        <input
                          id={id}
                          name={id}
                          type="time"
                          defaultValue={hoursValue(weekday, slot, edge)}
                          aria-invalid={Boolean(error) || undefined}
                        />
                      </span>
                    );
                  })}
                </div>
              ))}
              {error && (
                <p id={`hours-${weekday}-error`} className="field__error">
                  {t(`errors.hours.${error}`)}
                </p>
              )}
            </fieldset>
          );
        })}
      </fieldset>

      <fieldset>
        <legend>{t("services.legend")}</legend>
        <p className="field__hint">{t("services.hint")}</p>
        {systems.map((system) => {
          const checked = system.items.filter((item) => services.has(item.id)).length;
          return (
            <details key={system.id} className="checklist" open={checked > 0}>
              <summary>{t("services.system", { system: system.label, checked })}</summary>
              <ul className="checklist__items">
                {system.items.map((item) => (
                  <li key={item.id} className="choice-inline">
                    <input
                      type="checkbox"
                      id={`service-${item.id}`}
                      name="services"
                      value={item.id}
                      defaultChecked={services.has(item.id)}
                    />
                    <label htmlFor={`service-${item.id}`}>{item.label}</label>
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </fieldset>

      <fieldset>
        <legend>{t("languages.legend")}</legend>
        <ul className="checklist__items">
          {languages.map((language) => (
            <li key={language.code} className="choice-inline">
              <input
                type="checkbox"
                id={`language-${language.code}`}
                name="languages"
                value={language.code}
                defaultChecked={spoken.has(language.code)}
              />
              <label htmlFor={`language-${language.code}`}>
                {language.name}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="field">
        <label htmlFor="radiusKm">{t("radius.label")}</label>
        <p id="radiusKm-hint" className="field__hint">
          {t("radius.hint", radius)}
        </p>
        <input
          id="radiusKm"
          name="radiusKm"
          type="number"
          inputMode="numeric"
          min={radius.min}
          max={radius.max}
          step={1}
          defaultValue={radiusValue}
          required
          aria-describedby={state.errors?.radius ? "radiusKm-hint radiusKm-error" : "radiusKm-hint"}
          aria-invalid={Boolean(state.errors?.radius) || undefined}
        />
        {state.errors?.radius && (
          <p id="radiusKm-error" className="field__error">
            {t(`errors.radius.${state.errors.radius}`, radius)}
          </p>
        )}
      </div>

      <button type="submit" className="button" disabled={pending}>
        {t("submit")}
      </button>
    </form>
  );
}
