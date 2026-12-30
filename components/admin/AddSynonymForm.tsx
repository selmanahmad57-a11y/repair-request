"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { addSynonymFromMissAction, type AddSynonymState } from "@/app/[locale]/admin/actions";
import { SubmitButton } from "@/components/SubmitButton";

interface Props {
  /** Recherche sans résultat (texte normalisé). */
  miss: string;
  groups: { label: string; entries: { value: string; label: string }[] }[];
  languages: { code: string; name: string }[];
  defaultLanguage: string;
}

/** Ajoute la recherche comme synonyme d'une entrée existante, dans la langue choisie. */
export function AddSynonymForm({ miss, groups, languages, defaultLanguage }: Props) {
  const t = useTranslations("Admin.addMiss");
  const [state, action] = useActionState<AddSynonymState, FormData>(addSynonymFromMissAction, {});
  return (
    <form action={action} className="form admin-section">
      <input type="hidden" name="miss" value={miss} />
      <fieldset>
        <legend>{t("synonymLegend")}</legend>
        {state.error && (
          <p className="field__error" role="alert">
            {state.error === "missResolved" ? t("resolved") : t("targetInvalid")}
          </p>
        )}
        <div className="field">
          <label htmlFor="target">{t("synonymTarget")}</label>
          <select id="target" name="target" required defaultValue="">
            <option value="" disabled>
              {t("synonymTarget")}
            </option>
            {groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.entries.map((entry) => (
                  <option key={entry.value} value={entry.value}>
                    {entry.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="language">{t("synonymLanguage")}</label>
          <select id="language" name="language" defaultValue={defaultLanguage}>
            {languages.map((language) => (
              <option key={language.code} value={language.code}>
                {language.name}
              </option>
            ))}
          </select>
        </div>
        <SubmitButton className="button">
          {t("synonymSubmit")}
        </SubmitButton>
      </fieldset>
    </form>
  );
}
