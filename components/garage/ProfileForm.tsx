"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { saveProfileAction, type ProfileState } from "@/app/[locale]/garage/actions";
import { GARAGE_KINDS, vehicleTypeLabelKey, type Certification, type GarageKind, type Specialty, type VehicleType } from "@/lib/garages/capabilities";
import { hoursFieldName, intervalsOf, SLOTS, type OpeningInterval, type ProfileErrors, type Weekday } from "@/lib/garages/profile";
import type { ProfileList } from "@/lib/garages/profile-options";
import type { Energy } from "@/lib/vehicles/selection";
import { SubmitButton } from "@/components/SubmitButton";

interface Props {
  weekdays: { weekday: Weekday; name: string }[];
  systems: { id: number; label: string; items: { id: number; label: string }[] }[];
  languages: { code: string; name: string }[];
  radius: { min: number; max: number };
  specialties: readonly Specialty[];
  energies: readonly Energy[];
  vehicleTypes: readonly VehicleType[];
  makes: { id: number; name: string }[];
  certifications: readonly Certification[];
  initial: {
    hours: OpeningInterval[];
    serviceIds: number[];
    languages: string[];
    radiusKm: number;
    kind: GarageKind | null;
    specialties: Specialty[];
    acceptedEnergies: Energy[];
    acceptedVehicleTypes: VehicleType[];
    brandMakeIds: number[];
    certifications: Certification[];
  };
}

type ChoiceError = Extract<keyof ProfileErrors, "specialties" | "energies" | "vehicleTypes">;
const KIND_ERROR_ID = "kind-error";

/** Formulaire du profil (fonctionne sans JavaScript). Après une erreur, la saisie est réaffichée. */
export function ProfileForm(props: Props) {
  const { weekdays, systems, languages, radius, initial } = props;
  const t = useTranslations("Garage.profile");
  const options = useTranslations("GarageOptions");
  const vehicle = useTranslations("Vehicle");
  const [state, action] = useActionState<ProfileState, FormData>(saveProfileAction, {});
  const submitted = state.values;
  const checkedIn = (name: ProfileList, initialValues: readonly (string | number)[]) =>
    new Set(submitted ? submitted.lists[name] : initialValues.map(String));
  const kind = submitted ? (submitted.fields.kind ?? null) : initial.kind;
  const specialties = checkedIn("specialties", initial.specialties);
  const energies = checkedIn("energies", initial.acceptedEnergies);
  const vehicleTypes = checkedIn("vehicleTypes", initial.acceptedVehicleTypes);
  const brands = checkedIn("brands", initial.brandMakeIds);
  const certifications = checkedIn("certifications", initial.certifications);

  /** Liste de cases à cocher, avec message d'erreur éventuel (au moins une case attendue). */
  const choices = (
    name: ProfileList,
    values: readonly string[],
    label: (value: string) => string,
    checked: ReadonlySet<string>,
    error?: ChoiceError,
  ) => {
    const message = error ? state.errors?.[error] : undefined;
    return (
      <>
        <ul className="checklist__items" aria-describedby={message ? `${name}-error` : undefined}>
          {values.map((value) => (
            <li key={value} className="choice-inline">
              <input
                type="checkbox"
                id={`${name}-${value}`}
                name={name}
                value={value}
                defaultChecked={checked.has(value)}
                aria-invalid={Boolean(message) || undefined}
              />
              <label htmlFor={`${name}-${value}`}>{label(value)}</label>
            </li>
          ))}
        </ul>
        {message && error && (
          <p id={`${name}-error`} className="field__error">
            {t(`errors.${error}.${message}`)}
          </p>
        )}
      </>
    );
  };

  const hoursValue = (weekday: Weekday, slot: (typeof SLOTS)[number], edge: "open" | "close") => {
    if (submitted) return submitted.fields[hoursFieldName(weekday, slot, edge)] ?? "";
    const interval = intervalsOf(initial.hours, weekday).find((candidate) => candidate.slot === slot);
    return interval ? (edge === "open" ? interval.opensAt : interval.closesAt) : "";
  };
  const services = new Set(submitted ? submitted.lists.services.map(Number) : initial.serviceIds);
  const spoken = new Set(submitted ? submitted.lists.languages : initial.languages);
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

      <fieldset aria-describedby={state.errors?.kind ? KIND_ERROR_ID : undefined}>
        <legend>{t("kind.legend")}</legend>
        {GARAGE_KINDS.map((value) => (
          <div key={value} className="choice-inline">
            <input
              type="radio"
              id={`kind-${value}`}
              name="kind"
              value={value}
              defaultChecked={kind === value}
              aria-describedby={`kind-${value}-hint`}
              required
            />
            <label htmlFor={`kind-${value}`}>{options(`kinds.${value}`)}</label>
            <p id={`kind-${value}-hint`} className="field__hint">
              {t(`kind.${value}Hint`)}
            </p>
          </div>
        ))}
        {state.errors?.kind && (
          <p id={KIND_ERROR_ID} className="field__error">
            {t(`errors.kind.${state.errors.kind}`)}
          </p>
        )}
      </fieldset>

      <fieldset>
        <legend>{t("specialties.legend")}</legend>
        <p className="field__hint">{t("specialties.hint")}</p>
        {choices("specialties", props.specialties, (value) => options(`specialties.${value as Specialty}`), specialties, "specialties")}
      </fieldset>

      <fieldset>
        <legend>{t("energies.legend")}</legend>
        <p className="field__hint">{t("energies.hint")}</p>
        {choices("energies", props.energies, (value) => vehicle(`energies.${value as Energy}`), energies, "energies")}
      </fieldset>

      <fieldset>
        <legend>{t("vehicleTypes.legend")}</legend>
        <p className="field__hint">{t("vehicleTypes.hint")}</p>
        {choices(
          "vehicleTypes",
          props.vehicleTypes,
          (value) => options(vehicleTypeLabelKey(value)),
          vehicleTypes,
          "vehicleTypes",
        )}
      </fieldset>

      <fieldset>
        <legend>{t("brands.legend")}</legend>
        <p className="field__hint">{t("brands.hint")}</p>
        <details className="checklist" open={brands.size > 0}>
          <summary>{t("brands.summary", { checked: brands.size })}</summary>
          {choices(
            "brands",
            props.makes.map((make) => String(make.id)),
            (value) => props.makes.find((make) => String(make.id) === value)?.name ?? value,
            brands,
          )}
        </details>
      </fieldset>

      <fieldset>
        <legend>{t("certifications.legend")}</legend>
        <p className="field__hint">{t("certifications.hint")}</p>
        {choices(
          "certifications",
          props.certifications,
          (value) => options(`certifications.${value as Certification}`),
          certifications,
        )}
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

      <SubmitButton className="button">
        {t("submit")}
      </SubmitButton>
    </form>
  );
}
