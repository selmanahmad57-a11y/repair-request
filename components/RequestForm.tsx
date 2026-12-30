"use client";

import { useTranslations } from "next-intl";
import { useActionState, type ReactNode } from "react";
import { createRequestAction, type VehicleFormState } from "@/app/[locale]/vehicle/actions";
import { vehicleTypeHintKey, vehicleTypeLabelKey, type VehicleType } from "@/lib/garages/capabilities";
import { SubmitButton } from "@/components/SubmitButton";

/** Identifiant du formulaire : les champs du véhicule placés ailleurs dans la page y sont rattachés (attribut form). */
export const VEHICLE_FORM_ID = "vehicle-form";

interface Props {
  /** Véhicule complet : type et plaque sont demandés. Sinon, le bouton fait avancer la sélection (sans JavaScript). */
  vehicleChosen: boolean;
  /** Champs du véhicule placés dans le formulaire (avant le choix d'un véhicule). */
  children?: ReactNode;
  /** Exemple de plaque au format du pays (fiche du pays) ; null : aucun exemple. */
  plateExample: string | null;
  /** Paramètre vehicle.types ; le premier est présélectionné. */
  vehicleTypes: readonly VehicleType[];
}

/**
 * F1 : véhicule (champs de VehicleFields), type de véhicule, plaque facultative, puis création de la demande par le
 * seul bouton de la page. Fonctionne aussi sans JavaScript : tant que le véhicule n'est pas complet, l'action renvoie
 * à la page avec la sélection reçue.
 */
export function RequestForm({ vehicleChosen, children, plateExample, vehicleTypes }: Props) {
  const t = useTranslations("Vehicle");
  const options = useTranslations("GarageOptions");
  const [state, action] = useActionState<VehicleFormState, FormData>(createRequestAction, {});
  const vehicleType = state.vehicleType ?? vehicleTypes[0];
  const plateError = state.error === "invalidPlate";

  return (
    <form action={action} className="form" id={VEHICLE_FORM_ID} key={state.vehicleType ?? ""}>
      {children}
      {vehicleChosen && (
        <>
          <h2 id="request-title">{t("requestTitle")}</h2>
          <fieldset className="field">
            <legend>{t("vehicleType")}</legend>
            <div className="choices choices--grid choices--described">
              {vehicleTypes.map((value) => (
                <label key={value} className="choice" htmlFor={`vehicleType-${value}`}>
                  <input
                    type="radio"
                    id={`vehicleType-${value}`}
                    name="vehicleType"
                    value={value}
                    defaultChecked={value === vehicleType}
                    aria-labelledby={`vehicleType-${value}-label`}
                    aria-describedby={`vehicleType-${value}-hint`}
                  />
                  <span className="choice__text">
                    <span id={`vehicleType-${value}-label`}>{options(vehicleTypeLabelKey(value))}</span>
                    <span id={`vehicleType-${value}-hint`} className="choice__hint">
                      {t(vehicleTypeHintKey(value))}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}
      {vehicleChosen && (
      <div className="field">
        <label htmlFor="plate">{t("plateLabel")}</label>
        <p id="plate-hint" className="field__hint">
          {plateExample ? t("plateHint", { example: plateExample }) : t("plateHintNoExample")}
        </p>
        <input
          id="plate"
          name="plate"
          type="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder={plateExample ?? undefined}
          defaultValue={state.plate}
          aria-invalid={plateError || undefined}
          aria-describedby={plateError ? "plate-hint plate-error" : "plate-hint"}
        />
        {plateError && (
          <p id="plate-error" className="field__error" role="alert">
            {plateExample ? t("plateInvalid", { example: plateExample }) : t("plateInvalidNoExample")}
          </p>
        )}
      </div>
      )}
      {state.error === "rateLimited" && (
        <p className="field__error" role="alert">
          {t("rateLimited", { minutes: state.retryMinutes ?? 0 })}
        </p>
      )}
      {/* Seul bouton de la page : fixé en bas de l'écran sur mobile, à la fin du formulaire sur ordinateur. */}
      <div className="step-bar">
        <SubmitButton className="button step-bar__submit" aria-describedby="vehicle-next">
          {t("createRequest")}
        </SubmitButton>
        <p id="vehicle-next" className="step-bar__next">
          {t("nextStep")}
        </p>
      </div>
    </form>
  );
}
