import { and, asc, eq } from "drizzle-orm";
import { cache } from "react";
import { getDb } from "@/lib/db/client";
import {
  catalogTranslations,
  itemVehicleRules,
  repairItems,
  repairSystems,
  symptomItems,
  symptoms,
  symptomVehicleRules,
} from "@/lib/db/schema";
import type { Energy } from "@/lib/vehicles/selection";
import type { Catalog } from "./applicability";

function group<K, V>(rows: { key: K; value: V }[]): Map<K, V[]> {
  const map = new Map<K, V[]>();
  for (const { key, value } of rows) map.set(key, [...(map.get(key) ?? []), value]);
  return map;
}

/**
 * Catalogue actif avec ses libellés dans la langue demandée (l'import garantit toutes les langues).
 * Mis en cache pour la durée d'une requête.
 */
export const loadCatalog = cache(async (language: string): Promise<Catalog> => {
  const db = getDb();
  const label = (type: "system" | "item" | "symptom", id: typeof repairSystems.id | typeof repairItems.id | typeof symptoms.id) =>
    and(eq(catalogTranslations.entityType, type), eq(catalogTranslations.entityId, id), eq(catalogTranslations.language, language));

  const [systemRows, itemRows, symptomRows, itemRules, symptomRules, links] = await Promise.all([
    db
      .select({
        id: repairSystems.id,
        key: repairSystems.key,
        label: catalogTranslations.label,
        icon: repairSystems.icon,
        examples: catalogTranslations.examples,
      })
      .from(repairSystems)
      .innerJoin(catalogTranslations, label("system", repairSystems.id))
      .where(eq(repairSystems.active, true))
      .orderBy(asc(repairSystems.sortOrder)),
    db
      .select({ id: repairItems.id, key: repairItems.key, systemId: repairItems.systemId, label: catalogTranslations.label })
      .from(repairItems)
      .innerJoin(catalogTranslations, label("item", repairItems.id))
      .where(eq(repairItems.active, true))
      .orderBy(asc(repairItems.sortOrder)),
    db
      .select({
        id: symptoms.id,
        key: symptoms.key,
        systemId: symptoms.systemId,
        label: catalogTranslations.label,
        urgent: symptoms.urgent,
      })
      .from(symptoms)
      .innerJoin(catalogTranslations, label("symptom", symptoms.id))
      .where(eq(symptoms.active, true))
      .orderBy(asc(symptoms.sortOrder)),
    db.select({ key: itemVehicleRules.itemId, value: itemVehicleRules.energy }).from(itemVehicleRules),
    db.select({ key: symptomVehicleRules.symptomId, value: symptomVehicleRules.energy }).from(symptomVehicleRules),
    db
      .select({ key: symptomItems.symptomId, value: symptomItems.itemId })
      .from(symptomItems)
      .orderBy(asc(symptomItems.symptomId), asc(symptomItems.rank)),
  ]);

  const itemEnergies = group<number, Energy>(itemRules);
  const symptomEnergies = group<number, Energy>(symptomRules);
  const probable = group<number, number>(links);
  return {
    systems: systemRows,
    items: itemRows.map((item) => ({ ...item, energies: itemEnergies.get(item.id) ?? [] })),
    symptoms: symptomRows.map((symptom) => ({
      ...symptom,
      energies: symptomEnergies.get(symptom.id) ?? [],
      itemIds: probable.get(symptom.id) ?? [],
    })),
  };
});
