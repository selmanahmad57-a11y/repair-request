"use client";

import { useTranslations } from "next-intl";
import { useEffect, useTransition } from "react";
import { Combobox } from "@/components/Combobox";
import { useRouter } from "@/i18n/navigation";
import type { NamedChoice } from "@/lib/vehicles/choice";
import { UNKNOWN_GENERATION } from "@/lib/vehicles/constants";
import type { Energy, EngineField, IntegerRange, VehicleSelection } from "@/lib/vehicles/selection";

/**
 * Champs à placer en tête quand la page revient (liste d'identifiants, le premier présent l'emporte). Variable du
 * module : elle survit au remplacement du composant quand la sélection change la structure de la page.
 */
let pendingFocus: string[] = [];

interface Props {
  /** Formulaire de la demande (attribut form) : les champs sont envoyés avec lui, où qu'ils soient dans la page. */
  form: string;
  selection: VehicleSelection;
  makes: readonly NamedChoice[];
  make?: NamedChoice;
  /** null : marque pas encore choisie. */
  models: readonly NamedChoice[] | null;
  model?: NamedChoice;
  /** Générations du modèle choisi (libellés avec années) ; vide : pas de génération à choisir. */
  generations: readonly { id: number; label: string }[];
  generationDecided: boolean;
  energies: readonly Energy[];
  energy?: Energy;
  variants: readonly { id: number; label: string }[];
  variant?: number;
  ranges: Record<EngineField, IntegerRange>;
  outOfRange: readonly EngineField[];
}

/**
 * F1 — sélection pas à pas : marque et modèle (champs à suggestions), génération, énergie (grille), version,
 * cylindrée et puissance (alignées). Chaque choix s'applique aussitôt (la page se met à jour, sans bouton) ; sans
 * JavaScript, les champs partent avec le seul bouton de la page et le serveur reprend la sélection.
 */
export function VehicleFields(props: Props) {
  const { form, selection, make, model, generations, energy, variants, ranges } = props;
  const t = useTranslations("Vehicle");
  const router = useRouter();
  const [, startTransition] = useTransition();

  useEffect(() => {
    const target = pendingFocus.map((id) => document.getElementById(id)).find((element) => element !== null);
    pendingFocus = [];
    if (!target) return;
    // Champ replié dans « Changer de véhicule » : la partie est rouverte avant d'y revenir.
    const details = target.closest("details");
    if (details && !details.open) details.open = true;
    target.focus();
  }, []);

  /** Nouvelle sélection : tout ce qui dépend du champ modifié est oublié (sauf l'énergie déjà connue). */
  const apply = (changes: Partial<Record<keyof VehicleSelection, string | number | undefined>>, focus: string[]) => {
    const query: Record<string, string> = {};
    for (const [key, value] of Object.entries({ ...selectionQuery(selection), ...changes })) {
      if (value !== undefined && value !== "") query[key] = String(value);
    }
    pendingFocus = focus;
    startTransition(() => router.replace({ pathname: "/vehicle", query }, { scroll: false }));
  };

  const firstEnergy = `energy-${props.energies[0]}`;

  return (
    <>
      <Combobox
        id="make"
        name="make"
        textName="makeName"
        label={t("make")}
        choices={props.makes}
        value={make}
        form={form}
        required
        onSelect={(choice) =>
          apply({ make: choice.id, model: undefined, generation: undefined, variant: undefined, displacementCc: undefined, powerHp: undefined }, [
            "model",
          ])
        }
      />

      {make && props.models?.length === 0 && <p className="field__hint">{t("noModels")}</p>}

      {make && props.models && props.models.length > 0 && (
        <Combobox
          id="model"
          name="model"
          textName="modelName"
          label={t("model")}
          hint={null}
          choices={props.models}
          value={model}
          form={form}
          required
          onSelect={(choice) =>
            apply({ model: choice.id, generation: undefined, variant: undefined, displacementCc: undefined, powerHp: undefined }, [
              "generation",
              firstEnergy,
            ])
          }
        />
      )}

      {model && generations.length > 0 && (
        <div className="field">
          <label htmlFor="generation">{t("generation")}</label>
          <p id="generation-hint" className="field__hint">
            {t("generationHint")}
          </p>
          <select
            id="generation"
            name="generation"
            form={form}
            required
            aria-describedby="generation-hint"
            defaultValue={selection.generation !== undefined ? String(selection.generation) : ""}
            onChange={(event) => apply({ generation: event.target.value, variant: undefined }, ["generation"])}
          >
            <option value="" disabled>
              {t("choose")}
            </option>
            {generations.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
            <option value={UNKNOWN_GENERATION}>{t("generationUnknown")}</option>
          </select>
        </div>
      )}

      {/* Énergie déjà connue (ex. reconnue par la recherche) : conservée tant que la génération n'est pas choisie. */}
      {!props.generationDecided && selection.energy && <input type="hidden" name="energy" value={selection.energy} form={form} />}

      {props.generationDecided && (
        <fieldset className="field">
          <legend>{t("energy")}</legend>
          <div className="choices choices--grid">
            {props.energies.map((value) => (
              <label key={value} className="choice" htmlFor={`energy-${value}`}>
                <input
                  type="radio"
                  id={`energy-${value}`}
                  name="energy"
                  value={value}
                  form={form}
                  required
                  defaultChecked={energy === value}
                  onChange={() => apply({ energy: value, variant: undefined }, [`energy-${value}`])}
                />
                {t(`energies.${value}`)}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {energy && variants.length > 0 && (
        <div className="field">
          <label htmlFor="variant">{t("variant")}</label>
          <select
            id="variant"
            name="variant"
            form={form}
            defaultValue={props.variant ?? ""}
            onChange={(event) => apply({ variant: event.target.value || undefined, displacementCc: undefined, powerHp: undefined }, ["variant"])}
          >
            <option value="">{t("variantUnknown")}</option>
            {variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {energy && !props.variant && (
        <div className="field-row field-row--aligned">
          <EngineInput field="displacementCc" form={form} range={ranges.displacementCc} value={selection.displacementCc} invalid={props.outOfRange.includes("displacementCc")} />
          <EngineInput field="powerHp" form={form} range={ranges.powerHp} value={selection.powerHp} invalid={props.outOfRange.includes("powerHp")} />
        </div>
      )}
    </>
  );
}

/** Cylindrée ou puissance (facultatives) : bornes des paramètres dans le champ et dans l'aide ; erreur si hors bornes. */
function EngineInput({ field, form, range, value, invalid }: { field: EngineField; form: string; range: IntegerRange; value?: number; invalid: boolean }) {
  const t = useTranslations("Vehicle");
  const cc = field === "displacementCc";
  return (
    <div className="field">
      <label htmlFor={field}>{t(cc ? "displacement" : "power")}</label>
      <p id={`${field}-hint`} className="field__hint">
        {t(cc ? "displacementRange" : "powerRange", { min: range.min, max: range.max })}
      </p>
      <input
        id={field}
        name={field}
        type="number"
        inputMode="numeric"
        form={form}
        min={range.min}
        max={range.max}
        step={1}
        defaultValue={value}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${field}-hint ${field}-error` : `${field}-hint`}
      />
      {invalid && (
        <p id={`${field}-error`} className="field__error" role="alert">
          {t(cc ? "displacementOutOfRange" : "powerOutOfRange", { min: range.min, max: range.max })}
        </p>
      )}
    </div>
  );
}

function selectionQuery(selection: VehicleSelection): Partial<Record<keyof VehicleSelection, string | number>> {
  return Object.fromEntries(Object.entries(selection).filter(([, value]) => value !== undefined)) as Partial<
    Record<keyof VehicleSelection, string | number>
  >;
}
