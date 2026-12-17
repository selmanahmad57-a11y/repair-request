import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { settingSchemas } from "@/lib/config/settings";
import { vehicleTypeHintKey, vehicleTypeLabelKey } from "@/lib/garages/capabilities";
import { filterChoices, matchChoice } from "@/lib/vehicles/choice";
import { readSeedData } from "@/scripts/seed/data";

const makes = [
  { id: 1, name: "Citroën" },
  { id: 2, name: "Mercedes-Benz" },
  { id: 3, name: "Renault" },
  { id: 4, name: "Rover" },
  { id: 5, name: "DS" },
  { id: 6, name: "Dacia" },
];

describe("F1 — marque et modèle à saisie (sans accents requis)", () => {
  it("filtre sans accents, sans casse ni ponctuation ; les noms qui commencent par la saisie d'abord", () => {
    expect(filterChoices(makes, "citroen").map((m) => m.name)).toEqual(["Citroën"]);
    expect(filterChoices(makes, "CITROËN").map((m) => m.name)).toEqual(["Citroën"]);
    expect(filterChoices(makes, "mercedes benz").map((m) => m.name)).toEqual(["Mercedes-Benz"]);
    expect(filterChoices(makes, "mercedesbenz").map((m) => m.name)).toEqual(["Mercedes-Benz"]);
    expect(filterChoices(makes, "ro").map((m) => m.name)).toEqual(["Rover", "Citroën"]);
    expect(filterChoices(makes, "").map((m) => m.name)).toHaveLength(makes.length);
  });

  it("une saisie libre désigne un choix : nom identique, sinon seule suggestion ; rien si ambiguë ou vide", () => {
    expect(matchChoice(makes, "renault")?.id).toBe(3);
    expect(matchChoice(makes, "citroen")?.id).toBe(1);
    // Nom exact, même court.
    expect(matchChoice(makes, "ds")?.id).toBe(5);
    expect(matchChoice(makes, "merc")?.id).toBe(2);
    expect(matchChoice(makes, "r")).toBeUndefined();
    expect(matchChoice(makes, "   ")).toBeUndefined();
    expect(matchChoice(makes, "tesla")).toBeUndefined();
  });
});

describe("F1, F4, F8 — catégories de véhicule (paramètre vehicle.types)", () => {
  const types = settingSchemas["vehicle.types"].parse(readSeedData().settings.find((s) => s.key === "vehicle.types")?.value);
  const languages = readSeedData()
    .languages.filter((language) => language.active)
    .map((language) => language.code);

  it("ne se chevauchent pas : « 4x4 » n'est plus une catégorie (un 4x4 est une voiture)", () => {
    expect(types).toEqual(["car", "van", "motorhome"]);
    expect(() => settingSchemas["vehicle.types"].parse(["car", "car"])).toThrow();
    expect(() => settingSchemas["vehicle.types"].parse(["Car"])).toThrow();
  });

  it("chaque catégorie a un libellé et une définition dans chaque langue active", () => {
    expect(languages.length).toBeGreaterThan(0);
    for (const language of languages) {
      const messages = JSON.parse(readFileSync(`messages/${language}.json`, "utf8")) as {
        GarageOptions: Record<string, Record<string, string>>;
        Vehicle: Record<string, Record<string, string>>;
      };
      for (const type of types) {
        const [, label] = vehicleTypeLabelKey(type).split(".");
        const [, hint] = vehicleTypeHintKey(type).split(".");
        expect(messages.GarageOptions.vehicleTypes?.[label!], `${language} ${type}`).toBeTruthy();
        expect(messages.Vehicle.vehicleTypeHints?.[hint!], `${language} ${type}`).toBeTruthy();
      }
    }
  });
});
