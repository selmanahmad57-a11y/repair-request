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
    label: "Freins",
    icon: "brake",
    examples: ["Bruit", "pédale", "vibrations"],
    items: [item(10, "pads", 1), item(11, "discs", 1), item(12, "fluid", 1)],
    symptoms: [
      { id: 100, key: "brake_noise", systemId: 1, label: "Bruit", energies: [], itemIds: [10, 11], urgent: false, probableItems: [item(10, "pads", 1), item(11, "discs", 1)] },
      { id: 101, key: "soft_brake_pedal", systemId: 1, label: "Pédale molle", energies: [], itemIds: [12], urgent: true, probableItems: [item(12, "fluid", 1)] },
    ],
  },
  {
    id: 2,
    key: "electrical",
    label: "Électricité",
    icon: "inconnue",
    examples: ["Batterie", "éclairage", "voyants"],
    items: [item(20, "battery", 2)],
    symptoms: [{ id: 200, key: "no_start", systemId: 2, label: "Ne démarre pas", energies: [], itemIds: [20], urgent: false, probableItems: [item(20, "battery", 2)] }],
  },
];

describe("F2 — étape « panne » : thèmes, « Les plus demandés », sélection", () => {
  const themes = pickerThemes(systems);

  it("thèmes : icône et exemples du catalogue (icône inconnue → icône par défaut), clés préfixées, badge urgent", () => {
    expect(themes.map(({ key, icon, examples }) => ({ key, icon, examples }))).toEqual([
      { key: "brakes", icon: "brake", examples: ["Bruit", "pédale", "vibrations"] },
      { key: "electrical", icon: "wrench", examples: ["Batterie", "éclairage", "voyants"] },
    ]);
    expect(themes[0]?.symptoms).toEqual([
      { id: "symptom:brake_noise", key: "brake_noise", label: "Bruit", urgent: false },
      { id: "symptom:soft_brake_pedal", key: "soft_brake_pedal", label: "Pédale molle", urgent: true },
    ]);
    expect(themes[0]?.items.map((entry) => entry.id)).toEqual(["item:pads", "item:discs", "item:fluid"]);
  });

  it("« Les plus demandés » : ordre du paramètre, clés absentes pour ce véhicule ou répétées sautées, plafond respecté", () => {
    expect(frequentEntries(themes, ["no_start", "black_smoke", "brake_noise", "no_start"], 8).map((entry) => entry.key)).toEqual(["no_start", "brake_noise"]);
    expect(frequentEntries(themes, ["no_start", "brake_noise"], 1).map((entry) => entry.key)).toEqual(["no_start"]);
  });

  it("compteur par thème, clés inconnues ignorées", () => {
    const counts = selectedByTheme(["symptom:brake_noise", "item:discs", "item:battery", "item:unknown"], entryIndex(themes));
    expect(Object.fromEntries(counts)).toEqual({ brakes: 2, electrical: 1 });
  });

  it("paramètres livrés : 6 symptômes « les plus demandés », tous dans le catalogue, avec des remplaçants", () => {
    const seed = new Map(readSeedData().settings.map((setting) => [setting.key, setting.value]));
    const keys = settingSchemas["catalog.frequent_symptoms"].parse(seed.get("catalog.frequent_symptoms"));
    const max = settingSchemas["catalog.frequent_symptoms_max"].parse(seed.get("catalog.frequent_symptoms_max"));
    const known = new Set(catalogFile.symptoms.map((symptom) => symptom.key));
    expect(keys.filter((key) => !known.has(key))).toEqual([]);
    // hardcode-ok: nombre fixé par la demande (« 6 symptômes dont la liste est un paramètre »)
    expect(max).toBe(6);
    // Des clés en plus du plafond : un symptôme masqué pour le véhicule (voyant moteur sur une électrique) est remplacé.
    expect(keys.length).toBeGreaterThan(max);
  });
});
