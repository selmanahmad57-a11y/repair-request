import { vehicleEnergy } from "@/lib/db/schema/vehicles";
import type { Energy } from "@/lib/vehicles/selection";

/**
 * Formulaire d'une entrée du catalogue dans l'administration (F9) : lecture et validation côté serveur.
 * Champs : type, key (création seulement), systemId, active, label.<langue>, synonyms.<langue> (un par ligne),
 * energies (cases à cocher, aucune = toutes), item.<rang> (pièces probables d'un symptôme, dans l'ordre),
 * urgent (symptôme seulement).
 */
export type EntryType = "item" | "symptom";

export const ENTRY_TYPES: readonly EntryType[] = ["item", "symptom"];

export interface EntryInput {
  type: EntryType;
  key: string;
  systemId: number;
  active: boolean;
  labels: Record<string, string>;
  synonyms: Record<string, string[]>;
  energies: Energy[];
  /** Pièces probables (symptôme), de la plus à la moins probable. */
  items: number[];
  /** Symptôme à faire vérifier sans attendre (badge « Urgent ») ; toujours faux pour une pièce. */
  urgent: boolean;
}

export type EntryFieldError =
  | "typeInvalid"
  | "keyInvalid"
  | "systemInvalid"
  | "labelRequired"
  | "labelTooLong"
  | "synonymTooLong"
  | "itemsRequired"
  | "itemsDuplicate";

export interface EntryFormRules {
  /** Langues actives : un libellé est exigé dans chacune. */
  languages: string[];
  labelMaxLength: number;
  maxProbableItems: number;
  /** Systèmes existants (identifiants). */
  systemIds: number[];
  /** Pièces existantes (identifiants). */
  itemIds: number[];
}

/** Clé : minuscules, chiffres, « _ », comme dans catalog.json. */
export const ENTRY_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;
// hardcode-ok: longueur de la colonne key (varchar(64)) du schéma
const KEY_MAX_LENGTH = 64;

export type EntryParseResult =
  | { ok: true; value: EntryInput }
  | { ok: false; errors: Record<string, EntryFieldError>; value: Partial<EntryInput> };

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function positiveInt(value: string): number | null {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

/**
 * Lit et valide le formulaire. Pour une modification, `existing` donne le type et la clé (non modifiables).
 * Les erreurs sont indexées par nom de champ (« key », « label.fr », « synonyms.ar », « items »…).
 */
export function parseEntryForm(
  form: FormData,
  rules: EntryFormRules,
  existing?: { type: EntryType; key: string },
): EntryParseResult {
  const errors: Record<string, EntryFieldError> = {};

  const rawType = existing?.type ?? text(form, "type");
  const type = ENTRY_TYPES.find((candidate) => candidate === rawType);
  if (!type) errors.type = "typeInvalid";

  const key = existing?.key ?? text(form, "key");
  if (!existing && (!ENTRY_KEY_PATTERN.test(key) || key.length > KEY_MAX_LENGTH)) errors.key = "keyInvalid";

  const systemId = positiveInt(text(form, "systemId"));
  if (systemId === null || !rules.systemIds.includes(systemId)) errors.systemId = "systemInvalid";

  const labels: Record<string, string> = {};
  const synonyms: Record<string, string[]> = {};
  for (const language of rules.languages) {
    const label = text(form, `label.${language}`);
    labels[language] = label;
    if (!label) errors[`label.${language}`] = "labelRequired";
    else if (label.length > rules.labelMaxLength) errors[`label.${language}`] = "labelTooLong";

    const terms = text(form, `synonyms.${language}`)
      .split(/\r?\n/)
      .map((term) => term.trim())
      .filter(Boolean);
    synonyms[language] = [...new Set(terms)];
    if (terms.some((term) => term.length > rules.labelMaxLength)) errors[`synonyms.${language}`] = "synonymTooLong";
  }

  const energies = form
    .getAll("energies")
    .filter((value): value is Energy => typeof value === "string" && (vehicleEnergy.enumValues as readonly string[]).includes(value));

  const items: number[] = [];
  if (type === "symptom") {
    for (let rank = 0; rank < rules.maxProbableItems; rank += 1) {
      const id = positiveInt(text(form, `item.${rank}`));
      if (id !== null && rules.itemIds.includes(id)) items.push(id);
    }
    if (items.length === 0) errors.items = "itemsRequired";
    else if (new Set(items).size !== items.length) errors.items = "itemsDuplicate";
  }

  const value = {
    type,
    key,
    systemId: systemId ?? undefined,
    active: form.get("active") === "on",
    labels,
    synonyms,
    energies: [...new Set(energies)],
    items,
    urgent: type === "symptom" && form.get("urgent") === "on",
  };
  if (Object.keys(errors).length > 0 || !type || systemId === null) return { ok: false, errors, value };
  return { ok: true, value: { ...value, type, systemId } };
}
