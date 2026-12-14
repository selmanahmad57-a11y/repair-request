"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { createRequestAction, type VehicleFormState } from "@/app/[locale]/vehicle/actions";
import type { VehicleType } from "@/lib/garages/capabilities";

interface Props {
  /** Sélection du véhicule à renvoyer telle quelle : l'action la revalide contre le référentiel. */
  selection: Record<string, string>;
  plateExample: string;
  /** Paramètre vehicle.types ; le premier est présélectionné. */
  vehicleTypes: readonly VehicleType[];
}

/** Fin de F1 : type de véhicule, plaque facultative, puis création de la demande. Fonctionne aussi sans JavaScript. */
export function RequestForm({ selection, plateExample, vehicleTypes }: Props) {
  const t = useTranslations("Vehicle");
  const options = useTranslations("GarageOptions");
  const [state, action, pending] = useActionState<VehicleFormState, FormData>(createRequestAction, {});
  const vehicleType = state.vehicleType ?? vehicleTypes[0];
  const plateError = state.error === "invalidPlate";

  return (
    <form action={action} className="form" key={state.vehicleType ?? ""}>
      {Object.entries(selection).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <fieldset>
        <legend>{t("vehicleType")}</legend>
        {vehicleTypes.map((value) => (
          <div key={value} className="choice-inline">
            <input type="radio" id={`vehicleType-${value}`} name="vehicleType" value={value} defaultChecked={value === vehicleType} />
            <label htmlFor={`vehicleType-${value}`}>{options(`vehicleTypes.${value}`)}</label>
          </div>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="plate">{t("plateLabel")}</label>
        <p id="plate-hint" className="field__hint">
          {t("plateHint", { example: plateExample })}
        </p>
        <input
          id="plate"
          name="plate"
          type="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          defaultValue={state.plate}
          aria-invalid={plateError || undefined}
          aria-describedby={plateError ? "plate-hint plate-error" : "plate-hint"}
        />
        {plateError && (
          <p id="plate-error" className="field__error" role="alert">
            {t("plateInvalid", { example: plateExample })}
          </p>
        )}
      </div>
      {state.error === "rateLimited" && (
        <p className="field__error" role="alert">
          {t("rateLimited", { minutes: state.retryMinutes ?? 0 })}
        </p>
      )}
      {state.error === "invalidVehicle" && (
        <p className="field__error" role="alert">
          {t("vehicleInvalid")}
        </p>
      )}
      <button type="submit" className="button" disabled={pending}>
        {t("createRequest")}
      </button>
    </form>
  );
}
