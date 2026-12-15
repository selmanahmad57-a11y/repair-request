import { describe, expect, it } from "vitest";
import catalogFile from "@/scripts/catalog/catalog.json";
import { settingSchemas } from "@/lib/config/settings";
import type { FilteredSystem } from "@/lib/catalog/applicability";
import { entryIndex, frequentEntries, pickerThemes, selectedByTheme } from "@/lib/catalog/picker";
import { readSeedData } from "@/scripts/seed/data";

const item = (id: number, key: string, systemId: number) => ({ id, key, systemId, label: key.toUpperCase(), energies: [] });
const systems: FilteredSystem[] = [
  {
    id: 1,
    key: "brakes",
    label: "Freinage",
    items: [item(10, "pads", 1), item(11, "discs", 1), item(12, "fluid", 1)],
    symptoms: [
      { id: 100, key: "brake_noise", systemId: 1, label: "Bruit", energies: [], itemIds: [10, 11, 12], probableItems: [item(10, "pads", 1), item(11, "discs", 1), item(12, "fluid", 1)] },
    ],
  },
  {
    id: 2,
    key: "electrical",
    label: "Électricité",
    items: [item(20, "battery", 2)],
    symptoms: [{ id: 200, key: "no_start", systemId: 2, label: "Ne démarre pas", energies: [], itemIds: [20], probableItems: [item(20, "battery", 2)] }],
  },
];

describe("F2 — étape « panne » : thèmes, symptômes fréquents, sélection", () => {
  const themes = pickerThemes(systems, 2);

  it("thèmes : clés de sélection préfixées, pièces probables limitées au paramètre", () => {
    expect(themes[0]?.symptoms[0]).toEqual({ id: "symptom:brake_noise", key: "brake_noise", label: "Bruit", probable: ["PADS", "DISCS"] });
    expect(themes[0]?.items.map((entry) => entry.id)).toEqual(["item:pads", "item:discs", "item:fluid"]);
  });

  it("symptômes fréquents : ordre du paramètre, clés absentes pour ce véhicule sautées, plafond respecté", () => {
    expect(frequentEntries(themes, ["no_start", "black_smoke", "brake_noise"], 8).map((entry) => entry.key)).toEqual(["no_start", "brake_noise"]);
    expect(frequentEntries(themes, ["no_start", "brake_noise"], 1).map((entry) => entry.key)).toEqual(["no_start"]);
  });

  it("compteur par thème, clés inconnues ignorées", () => {
    const counts = selectedByTheme(["symptom:brake_noise", "item:discs", "item:battery", "item:unknown"], entryIndex(themes));
    expect(Object.fromEntries(counts)).toEqual({ brakes: 2, electrical: 1 });
  });

  it("paramètres livrés : 6 à 8 symptômes fréquents, tous présents dans le catalogue", () => {
    const seed = new Map(readSeedData().settings.map((setting) => [setting.key, setting.value]));
    const keys = settingSchemas["catalog.frequent_symptoms"].parse(seed.get("catalog.frequent_symptoms"));
    const max = settingSchemas["catalog.frequent_symptoms_max"].parse(seed.get("catalog.frequent_symptoms_max"));
    settingSchemas["catalog.probable_items_shown"].parse(seed.get("catalog.probable_items_shown"));
    const known = new Set(catalogFile.symptoms.map((symptom) => symptom.key));
    expect(keys.filter((key) => !known.has(key))).toEqual([]);
    // hardcode-ok: bornes de la demande (« 6 à 8 symptômes affichés d'emblée »)
    expect(max).toBeGreaterThanOrEqual(6);
    // hardcode-ok: bornes de la demande (« 6 à 8 symptômes affichés d'emblée »)
    expect(max).toBeLessThanOrEqual(8);
    expect(keys.length).toBeGreaterThanOrEqual(max);
  });
});
