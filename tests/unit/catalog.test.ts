import { describe, expect, it } from "vitest";
import { allowsEnergy, filterCatalog, type Catalog } from "@/lib/catalog/applicability";
import { ENERGIES, type Energy } from "@/lib/vehicles/selection";
import { readCatalog, resolveCatalog } from "@/scripts/catalog/lib/data";

const data = readCatalog();

/** Catalogue du dépôt sous la forme lue en base (ids séquentiels, libellés en français). */
function asCatalog(): Catalog {
  const systemIds = new Map(data.systems.map((s, i) => [s.key, i + 1]));
  const itemIds = new Map(data.items.map((it, i) => [it.key, i + 1]));
  return {
    systems: data.systems.map((s) => ({ id: systemIds.get(s.key)!, key: s.key, label: s.labels.fr!, icon: s.icon, examples: s.examples.fr! })),
    items: data.items.map((it) => ({
      id: itemIds.get(it.key)!,
      key: it.key,
      systemId: systemIds.get(it.system)!,
      label: it.labels.fr!,
      energies: it.energies,
    })),
    symptoms: data.symptoms.map((s, i) => ({
      id: i + 1,
      key: s.key,
      systemId: systemIds.get(s.system)!,
      label: s.labels.fr!,
      energies: s.energies,
      itemIds: s.items.map((k) => itemIds.get(k)!),
      urgent: s.urgent,
    })),
  };
}

function keysFor(energy: Energy) {
  const systems = filterCatalog(asCatalog(), energy);
  return {
    systems: systems.map((s) => s.key),
    items: systems.flatMap((s) => s.items.map((i) => i.key)),
    symptoms: systems.flatMap((s) => s.symptoms.map((s2) => s2.key)),
  };
}

describe("catalogue initial (scripts/catalog/catalog.json)", () => {
  it("compte au moins 100 entrées (pièces + symptômes) traduites dans toutes les langues", () => {
    expect(data.items.length + data.symptoms.length).toBeGreaterThanOrEqual(100);
    expect(data.languages.sort()).toEqual(["ar", "en", "fr", "pt"]);
    for (const entry of [...data.systems, ...data.items, ...data.symptoms]) {
      for (const language of data.languages) expect(entry.labels[language], `${entry.key} (${language})`).toBeTruthy();
    }
  });

  it("chaque entrée est proposée pour au moins une énergie", () => {
    const visible = new Set(ENERGIES.flatMap((energy) => [...keysFor(energy).items, ...keysFor(energy).symptoms]));
    for (const entry of [...data.items, ...data.symptoms]) expect(visible.has(entry.key), entry.key).toBe(true);
  });

  it("voiture électrique : ni vidange ni fumée noire, mais la batterie de traction", () => {
    const electric = keysFor("electric");
    for (const key of ["oil_change", "oil_and_filters", "spark_plugs", "timing_belt", "clutch_kit", "dpf", "adblue"]) {
      expect(electric.items).not.toContain(key);
    }
    for (const key of ["black_smoke", "engine_warning_light", "clutch_slipping", "high_consumption"]) {
      expect(electric.symptoms).not.toContain(key);
    }
    expect(electric.systems).not.toContain("exhaust");
    expect(electric.items).toEqual(expect.arrayContaining(["traction_battery", "brake_pads_front", "tyres", "cabin_filter"]));
    expect(electric.symptoms).toEqual(expect.arrayContaining(["reduced_range", "charging_fails", "brake_noise", "no_start"]));
  });

  it("diesel : préchauffage et AdBlue, sans bougies d'allumage ni recharge", () => {
    const diesel = keysFor("diesel");
    expect(diesel.items).toEqual(expect.arrayContaining(["glow_plugs", "adblue", "dpf", "oil_change"]));
    expect(diesel.items).not.toContain("spark_plugs");
    expect(diesel.items).not.toContain("traction_battery");
    expect(diesel.symptoms).not.toContain("reduced_range");
  });

  it("essence et GPL : bougies ; GPL seulement pour l'installation GPL", () => {
    expect(keysFor("petrol").items).toContain("spark_plugs");
    expect(keysFor("petrol").items).not.toContain("lpg_system");
    expect(keysFor("lpg").items).toEqual(expect.arrayContaining(["spark_plugs", "lpg_system"]));
  });

  it("un symptôme affiché a toujours au moins une pièce probable affichée", () => {
    for (const energy of ENERGIES) {
      for (const system of filterCatalog(asCatalog(), energy)) {
        for (const symptom of system.symptoms) {
          expect(symptom.probableItems.length, `${energy} / ${symptom.key}`).toBeGreaterThan(0);
          for (const item of symptom.probableItems) expect(allowsEnergy(item.energies, energy)).toBe(true);
        }
      }
    }
  });
});

describe("validation du fichier du catalogue", () => {
  const minimal = () => ({
    version: 1,
    energyGroups: { ice: ["petrol", "diesel"] },
    systems: [
      {
        key: "engine",
        icon: "engine",
        labels: { fr: "Moteur", en: "Engine" },
        examples: { fr: ["Voyant", "fumée", "puissance"], en: ["Light", "smoke", "power"] } as Record<string, string[]>,
      },
    ],
    items: [{ key: "turbo", system: "engine", labels: { fr: "Turbo", en: "Turbo" }, energies: "ice" }],
    symptoms: [{ key: "smoke", system: "engine", labels: { fr: "Fumée", en: "Smoke" }, items: ["turbo"], urgent: true }],
  });

  it("accepte un fichier correct et résout les groupes d'énergies", () => {
    const catalog = resolveCatalog(minimal(), ["fr", "en"]);
    expect(catalog.items[0]?.energies).toEqual(["petrol", "diesel"]);
    expect(catalog.symptoms[0]?.urgent).toBe(true);
    expect(catalog.systems[0]).toMatchObject({ icon: "engine", synonyms: {} });
  });

  it("thèmes : icône connue et exemples (3 par langue, dans chaque langue) exigés ; « urgent » faux par défaut", () => {
    const file = minimal();
    expect(() => resolveCatalog({ ...file, systems: [{ ...file.systems[0]!, icon: "rocket" }] }, ["fr", "en"])).toThrow();
    expect(() => resolveCatalog({ ...file, systems: [{ ...file.systems[0]!, examples: { fr: ["Voyant"], en: ["a", "b", "c"] } }] }, ["fr", "en"])).toThrow();
    expect(() => resolveCatalog({ ...file, systems: [{ ...file.systems[0]!, examples: { fr: ["a", "b", "c"] } }] }, ["fr", "en"])).toThrow(
      /exemples manquants en « en »/,
    );
    const { urgent, ...notUrgent } = file.symptoms[0]!;
    expect(urgent).toBe(true);
    expect(resolveCatalog({ ...file, symptoms: [notUrgent] }, ["fr", "en"]).symptoms[0]?.urgent).toBe(false);
  });

  it("catalogue du dépôt : chaque thème a une icône et 3 exemples par langue ; des symptômes urgents", () => {
    for (const system of data.systems) {
      for (const language of data.languages) expect(system.examples[language], `${system.key} ${language}`).toHaveLength(3);
    }
    expect(new Set(data.systems.map((system) => system.icon)).size).toBe(data.systems.length);
    expect(data.symptoms.filter((symptom) => symptom.urgent).map((symptom) => symptom.key)).toEqual(
      expect.arrayContaining(["soft_brake_pedal", "brake_warning_light"]),
    );
  });

  it("signale libellé manquant, référence inconnue, doublon et groupe inconnu", () => {
    const file = minimal();
    file.items.push({ key: "turbo", system: "brakes", labels: { fr: "Turbo", en: "Turbo" }, energies: "hybrid_only" });
    file.symptoms[0]!.items.push("unknown_item");
    file.systems[0]!.labels = { fr: "Moteur" } as typeof file.systems[0]["labels"];
    expect(() => resolveCatalog(file, ["fr", "en"])).toThrow(
      /pièce en double : turbo[\s\S]*libellé manquant en « en »[\s\S]*système inconnu « brakes »[\s\S]*groupe d'énergies inconnu[\s\S]*pièce inconnue « unknown_item »/,
    );
  });

  it("refuse une énergie inconnue et un symptôme sans pièce", () => {
    const file = minimal();
    expect(() => resolveCatalog({ ...file, energyGroups: { ice: ["kerosene"] } }, ["fr", "en"])).toThrow();
    expect(() => resolveCatalog({ ...file, symptoms: [{ ...file.symptoms[0], items: [] }] }, ["fr", "en"])).toThrow();
  });
});
