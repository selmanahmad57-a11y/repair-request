import type { FilteredSystem } from "./applicability";
import { themeIcon, type ThemeIconName } from "./icons";

/**
 * F2 — données de l'étape « panne » (components/request/IssuePicker.tsx) : thèmes (systèmes du catalogue filtré
 * selon le véhicule, dans l'ordre du catalogue) avec leur icône, leurs exemples, leurs symptômes et leurs pièces, sous
 * des clés de sélection « symptom:… » / « item:… ».
 */
export interface PickerEntry {
  /** Clé de sélection envoyée par le formulaire : « symptom:<clé> » ou « item:<clé> ». */
  id: string;
  /** Clé du catalogue (sans préfixe). */
  key: string;
  label: string;
  /** Symptôme marqué urgent dans le catalogue (badge). */
  urgent: boolean;
}

export interface PickerTheme {
  key: string;
  label: string;
  icon: ThemeIconName;
  /** Exemples de la tuile (« Voyant, fumée, puissance »). */
  examples: string[];
  symptoms: PickerEntry[];
  items: PickerEntry[];
}

export function pickerThemes(systems: readonly FilteredSystem[]): PickerTheme[] {
  return systems.map((system) => ({
    key: system.key,
    label: system.label,
    icon: themeIcon(system.icon),
    examples: system.examples,
    symptoms: system.symptoms.map((symptom) => ({
      id: `symptom:${symptom.key}`,
      key: symptom.key,
      label: symptom.label,
      urgent: symptom.urgent,
    })),
    items: system.items.map((item) => ({ id: `item:${item.key}`, key: item.key, label: item.label, urgent: false })),
  }));
}

/**
 * « Les plus demandés » : symptômes du paramètre catalog.frequent_symptoms, par priorité, qui conviennent au véhicule,
 * au plus `max` (catalog.frequent_symptoms_max). Une clé inconnue ou masquée pour ce véhicule est sautée.
 * Plus tard, une liste propre au modèle du véhicule pourra être passée ici à la place du paramètre global
 * (CAHIER_DES_CHARGES.md, F4 étape 1) : la fonction n'a pas à changer.
 */
export function frequentEntries(themes: readonly PickerTheme[], keys: readonly string[], max: number): PickerEntry[] {
  const byKey = new Map(themes.flatMap((theme) => theme.symptoms.map((symptom) => [symptom.key, symptom] as const)));
  return [...new Set(keys)].flatMap((key) => byKey.get(key) ?? []).slice(0, max);
}

/** Libellé et thème de chaque clé de sélection (étiquettes de la sélection, compteurs des tuiles). */
export function entryIndex(themes: readonly PickerTheme[]): Map<string, { label: string; theme: string }> {
  return new Map(
    themes.flatMap((theme) => [...theme.symptoms, ...theme.items].map((entry) => [entry.id, { label: entry.label, theme: theme.key }] as const)),
  );
}

/** Nombre d'entrées choisies par thème. */
export function selectedByTheme(selected: Iterable<string>, index: ReadonlyMap<string, { theme: string }>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const id of selected) {
    const theme = index.get(id)?.theme;
    if (theme) counts.set(theme, (counts.get(theme) ?? 0) + 1);
  }
  return counts;
}
