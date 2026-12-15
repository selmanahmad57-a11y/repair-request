import type { FilteredSystem } from "./applicability";

/**
 * F2 — données de l'étape « panne » (components/request/IssuePicker.tsx) : thèmes (systèmes du catalogue filtré
 * selon le véhicule) avec leurs symptômes et pièces, sous des clés de sélection « symptom:… » / « item:… ».
 */
export interface PickerEntry {
  /** Clé de sélection envoyée par le formulaire : « symptom:<clé> » ou « item:<clé> ». */
  id: string;
  /** Clé du catalogue (sans préfixe). */
  key: string;
  label: string;
  /** Pour un symptôme : libellés des pièces les plus probables, de la plus à la moins probable. */
  probable: string[];
}

export interface PickerTheme {
  key: string;
  label: string;
  symptoms: PickerEntry[];
  items: PickerEntry[];
}

/** `probableShown` : pièces probables gardées par symptôme (paramètre catalog.probable_items_shown). */
export function pickerThemes(systems: readonly FilteredSystem[], probableShown: number): PickerTheme[] {
  return systems.map((system) => ({
    key: system.key,
    label: system.label,
    symptoms: system.symptoms.map((symptom) => ({
      id: `symptom:${symptom.key}`,
      key: symptom.key,
      label: symptom.label,
      probable: symptom.probableItems.slice(0, probableShown).map((item) => item.label),
    })),
    items: system.items.map((item) => ({ id: `item:${item.key}`, key: item.key, label: item.label, probable: [] })),
  }));
}

/**
 * Symptômes fréquents (paramètre catalog.frequent_symptoms, par priorité) qui conviennent au véhicule, au plus `max`.
 * Une clé inconnue ou masquée pour ce véhicule est sautée.
 */
export function frequentEntries(themes: readonly PickerTheme[], keys: readonly string[], max: number): PickerEntry[] {
  const byKey = new Map(themes.flatMap((theme) => theme.symptoms.map((symptom) => [symptom.key, symptom] as const)));
  return keys.flatMap((key) => byKey.get(key) ?? []).slice(0, max);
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
