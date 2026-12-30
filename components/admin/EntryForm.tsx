"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { saveEntryAction, type EntryFormState } from "@/app/[locale]/admin/actions";
import type { EntryType } from "@/lib/catalog/admin-input";
import { SubmitButton } from "@/components/SubmitButton";

export interface EntryFormLanguage {
  code: string;
  /** Nom de la langue dans la langue de l'interface. */
  name: string;
  dir: "ltr" | "rtl";
}

export interface EntryFormProps {
  type: EntryType;
  /** Absent : création. */
  id?: number;
  defaults: {
    key: string;
    systemId: number | null;
    active: boolean;
    labels: Record<string, string>;
    synonyms: Record<string, string[]>;
    energies: string[];
    items: number[];
    urgent: boolean;
  };
  languages: EntryFormLanguage[];
  systems: { id: number; label: string }[];
  /** Pièces existantes, groupées par système (choix des pièces probables d'un symptôme). */
  itemGroups: { label: string; items: { id: number; label: string }[] }[];
  energies: { value: string; label: string }[];
  maxProbableItems: number;
  labelMaxLength: number;
  /** Recherche sans résultat d'origine (texte normalisé), marquée traitée à l'enregistrement. */
  miss?: string;
}

const domId = (name: string) => name.replace(/\./g, "-");
// hardcode-ok: hauteur visible (lignes) des zones de synonymes, présentation
const SYNONYM_ROWS = 4;

/** F9 — création ou modification d'une entrée du catalogue. Fonctionne aussi sans JavaScript. */
export function EntryForm(props: EntryFormProps) {
  const t = useTranslations("Admin.entry");
  const [state, action] = useActionState<EntryFormState, FormData>(saveEntryAction, {});
  const { defaults } = props;
  const values = state.values;
  const errors = state.errors ?? {};

  const text = (name: string, fallback: string) => {
    const value = values?.[name];
    return typeof value === "string" ? value : fallback;
  };
  const energies = values ? (Array.isArray(values.energies) ? values.energies : []) : defaults.energies;
  const active = values ? values.active === "on" : defaults.active;
  const urgent = values ? values.urgent === "on" : defaults.urgent;

  const errorFor = (name: string) => {
    const code = errors[name];
    if (!code) return null;
    return (
      <p id={`${domId(name)}-error`} className="field__error">
        {t(`errors.${code}`, { max: props.labelMaxLength })}
      </p>
    );
  };
  const describedBy = (name: string, hint?: string) =>
    [hint, errors[name] ? `${domId(name)}-error` : null].filter(Boolean).join(" ") || undefined;

  return (
    // La clé recrée le formulaire après une erreur : les champs reprennent la saisie renvoyée par l'action.
    <form action={action} className="form admin-form" key={JSON.stringify(values ?? {})}>
      <input type="hidden" name="type" value={props.type} />
      {props.id !== undefined && <input type="hidden" name="id" value={props.id} />}
      {props.miss && <input type="hidden" name="miss" value={props.miss} />}

      {Object.keys(errors).length > 0 && (
        <p className="field__error" role="alert">
          {t("errorSummary")}
        </p>
      )}
      {errors.type && errorFor("type")}

      {props.id === undefined && (
        <div className="field">
          <label htmlFor="key">{t("key")}</label>
          <p id="key-hint" className="field__hint">
            {t("keyHint")}
          </p>
          <input
            id="key"
            name="key"
            type="text"
            dir="ltr"
            required
            autoComplete="off"
            spellCheck={false}
            defaultValue={text("key", defaults.key)}
            aria-invalid={Boolean(errors.key) || undefined}
            aria-describedby={describedBy("key", "key-hint")}
          />
          {errorFor("key")}
        </div>
      )}

      <div className="field">
        <label htmlFor="systemId">{t("system")}</label>
        <select
          id="systemId"
          name="systemId"
          required
          defaultValue={text("systemId", defaults.systemId?.toString() ?? "")}
          aria-invalid={Boolean(errors.systemId) || undefined}
          aria-describedby={describedBy("systemId")}
        >
          <option value="">{t("choose")}</option>
          {props.systems.map((system) => (
            <option key={system.id} value={system.id}>
              {system.label}
            </option>
          ))}
        </select>
        {errorFor("systemId")}
      </div>

      <div className="field choice-inline">
        <input id="active" name="active" type="checkbox" defaultChecked={active} />
        <label htmlFor="active">{t("active")}</label>
      </div>

      {props.type === "symptom" && (
        <div className="field choice-inline">
          <input id="urgent" name="urgent" type="checkbox" defaultChecked={urgent} />
          <label htmlFor="urgent">{t("urgent")}</label>
        </div>
      )}

      <fieldset>
        <legend>{t("labelsLegend")}</legend>
        <p className="field__hint">{t("labelsHint")}</p>
        {props.languages.map((language) => {
          const name = `label.${language.code}`;
          return (
            <div className="field" key={name}>
              <label htmlFor={domId(name)}>{language.name}</label>
              <input
                id={domId(name)}
                name={name}
                type="text"
                lang={language.code}
                dir={language.dir}
                required
                maxLength={props.labelMaxLength}
                defaultValue={text(name, defaults.labels[language.code] ?? "")}
                aria-invalid={Boolean(errors[name]) || undefined}
                aria-describedby={describedBy(name)}
              />
              {errorFor(name)}
            </div>
          );
        })}
      </fieldset>

      <fieldset>
        <legend>{t("synonymsLegend")}</legend>
        <p id="synonyms-hint" className="field__hint">
          {t("synonymsHint")}
        </p>
        {props.languages.map((language) => {
          const name = `synonyms.${language.code}`;
          return (
            <div className="field" key={name}>
              <label htmlFor={domId(name)}>{language.name}</label>
              <textarea
                id={domId(name)}
                name={name}
                lang={language.code}
                dir={language.dir}
                rows={SYNONYM_ROWS}
                defaultValue={text(name, (defaults.synonyms[language.code] ?? []).join("\n"))}
                aria-invalid={Boolean(errors[name]) || undefined}
                aria-describedby={describedBy(name, "synonyms-hint")}
              />
              {errorFor(name)}
            </div>
          );
        })}
      </fieldset>

      <fieldset>
        <legend>{t("energiesLegend")}</legend>
        <p className="field__hint">{t("energiesHint")}</p>
        <div className="choices">
          {props.energies.map((energy) => (
            <div className="choice-inline" key={energy.value}>
              <input
                id={`energy-${energy.value}`}
                name="energies"
                type="checkbox"
                value={energy.value}
                defaultChecked={energies.includes(energy.value)}
              />
              <label htmlFor={`energy-${energy.value}`}>{energy.label}</label>
            </div>
          ))}
        </div>
      </fieldset>

      {props.type === "symptom" && (
        <fieldset aria-describedby={describedBy("items", "items-hint")}>
          <legend>{t("itemsLegend")}</legend>
          <p id="items-hint" className="field__hint">
            {t("itemsHint")}
          </p>
          {errorFor("items")}
          {Array.from({ length: props.maxProbableItems }, (_, rank) => {
            const name = `item.${rank}`;
            return (
              <div className="field" key={name}>
                <label htmlFor={domId(name)}>{t("itemRank", { rank: rank + 1 })}</label>
                <select id={domId(name)} name={name} defaultValue={text(name, defaults.items[rank]?.toString() ?? "")}>
                  <option value="">{t("none")}</option>
                  {props.itemGroups.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            );
          })}
        </fieldset>
      )}

      <SubmitButton className="button">
        {t("save")}
      </SubmitButton>
    </form>
  );
}
