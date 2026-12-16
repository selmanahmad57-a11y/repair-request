import type { Energy } from "@/lib/vehicles/selection";

/**
 * Filtrage du catalogue selon le véhicule (F2).
 * - Une pièce sans règle convient à toutes les énergies ; sinon, seulement aux énergies listées.
 * - Un symptôme est proposé si ses propres règles l'autorisent ET si au moins une de ses pièces probables convient
 *   (ex. « fumée noire » disparaît pour une voiture électrique : toutes ses pièces sont thermiques).
 * - Un système est proposé s'il lui reste au moins une pièce ou un symptôme.
 */
export function allowsEnergy(energies: readonly Energy[], energy: Energy): boolean {
  return energies.length === 0 || energies.includes(energy);
}

export interface CatalogItem {
  id: number;
  key: string;
  systemId: number;
  label: string;
  energies: Energy[];
}

export interface CatalogSymptom {
  id: number;
  key: string;
  systemId: number;
  label: string;
  energies: Energy[];
  /** Pièces probables, de la plus à la moins probable. */
  itemIds: number[];
  /** Badge « Urgent » (catalogue). */
  urgent: boolean;
}

export interface CatalogSystem {
  id: number;
  key: string;
  label: string;
  /** Icône de la tuile du thème (lib/catalog/icons.ts). */
  icon: string;
  /** Exemples affichés sur la tuile du thème, dans la langue demandée. */
  examples: string[];
}

export interface Catalog {
  systems: CatalogSystem[];
  items: CatalogItem[];
  symptoms: CatalogSymptom[];
}

export interface FilteredSystem extends CatalogSystem {
  items: CatalogItem[];
  symptoms: (CatalogSymptom & { probableItems: CatalogItem[] })[];
}

/** Catalogue réduit à ce qui convient à l'énergie du véhicule, groupé par système (ordre conservé). */
export function filterCatalog(catalog: Catalog, energy: Energy): FilteredSystem[] {
  const items = catalog.items.filter((item) => allowsEnergy(item.energies, energy));
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const symptoms = catalog.symptoms
    .filter((symptom) => allowsEnergy(symptom.energies, energy))
    .map((symptom) => ({
      ...symptom,
      probableItems: symptom.itemIds.flatMap((id) => itemsById.get(id) ?? []),
    }))
    .filter((symptom) => symptom.probableItems.length > 0);

  return catalog.systems
    .map((system) => ({
      ...system,
      items: items.filter((item) => item.systemId === system.id),
      symptoms: symptoms.filter((symptom) => symptom.systemId === system.id),
    }))
    .filter((system) => system.items.length > 0 || system.symptoms.length > 0);
}
