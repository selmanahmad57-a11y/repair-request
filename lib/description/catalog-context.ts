import type { FilteredSystem } from "@/lib/catalog/applicability";

/**
 * Entrées du catalogue proposées à l'IA (F3) : symptômes et pièces / prestations qui conviennent au véhicule,
 * avec leur libellé dans la langue du garage. Clé préfixée par le type : « symptom:brake_noise », « item:tyres ».
 */
export interface CatalogEntry {
  key: string;
  label: string;
  systemKey: string;
  systemLabel: string;
}

export function catalogEntries(systems: FilteredSystem[]): CatalogEntry[] {
  return systems.flatMap((system) => [
    ...system.symptoms.map((s) => ({ key: `symptom:${s.key}`, label: s.label, systemKey: system.key, systemLabel: system.label })),
    ...system.items.map((i) => ({ key: `item:${i.key}`, label: i.label, systemKey: system.key, systemLabel: system.label })),
  ]);
}

const SEPARATOR = " | ";

/** Une ligne par entrée : « - clé | libellé | système » (variable {{catalog}} du prompt issue-analysis). */
export function catalogPromptLines(entries: CatalogEntry[]): string {
  return entries.map((entry) => `- ${[entry.key, entry.label, entry.systemLabel].join(SEPARATOR)}`).join("\n");
}

/** Lecture inverse, pour l'adaptateur IA factice de développement. */
export function parseCatalogPromptLines(text: string): { key: string; label: string }[] {
  return text
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice("- ".length).split(SEPARATOR))
    .flatMap(([key, label]) => (key && label && /^(symptom|item):[a-z0-9_]+$/.test(key) ? [{ key, label }] : []));
}
