import { describe, expect, it } from "vitest";
import { readSeedData } from "@/scripts/seed/data";
import { engineFiguresOutOfRange, parseVehicleSelection, UNKNOWN_GENERATION } from "@/lib/vehicles/selection";

describe("parseVehicleSelection", () => {
  it("lit une sélection complète", () => {
    expect(
      parseVehicleSelection({ make: "3", model: "12", generation: "40", energy: "diesel", displacementCc: "1461", powerHp: "90" }),
    ).toEqual({ make: 3, model: 12, generation: 40, energy: "diesel", displacementCc: 1461, powerHp: 90 });
  });

  it("accepte « génération inconnue »", () => {
    expect(parseVehicleSelection({ make: "3", model: "12", generation: UNKNOWN_GENERATION }).generation).toBe(UNKNOWN_GENERATION);
  });

  it("ignore les valeurs invalides sans échouer", () => {
    expect(parseVehicleSelection({ make: "abc", energy: "kerosene", powerHp: "-5", displacementCc: "" })).toEqual({});
  });

  it("prend la première valeur d'un paramètre répété", () => {
    expect(parseVehicleSelection({ make: ["4", "5"] }).make).toBe(4);
  });
});

describe("engineFiguresOutOfRange (bornes en paramètres)", () => {
  const ranges = { displacementCc: { min: 49, max: 8400 }, powerHp: { min: 4, max: 1600 } };

  it("accepte les valeurs absentes et les bornes elles-mêmes", () => {
    expect(engineFiguresOutOfRange({}, ranges)).toEqual([]);
    expect(engineFiguresOutOfRange({ displacementCc: 49, powerHp: 1600 }, ranges)).toEqual([]);
  });

  it("signale chaque valeur hors bornes", () => {
    expect(engineFiguresOutOfRange({ displacementCc: 48, powerHp: 90 }, ranges)).toEqual(["displacementCc"]);
    expect(engineFiguresOutOfRange({ displacementCc: 1500, powerHp: 1601 }, ranges)).toEqual(["powerHp"]);
    expect(engineFiguresOutOfRange({ displacementCc: 9000, powerHp: 1 }, ranges)).toEqual(["displacementCc", "powerHp"]);
  });

  it("paramètres du seed : bornes réalistes (une Clio 1.5 dCi 90 ch est acceptée)", () => {
    const value = (key: string) => readSeedData().settings.find((s) => s.key === key)?.value as { min: number; max: number };
    const seeded = { displacementCc: value("vehicle.displacement_cc_range"), powerHp: value("vehicle.power_hp_range") };
    expect(engineFiguresOutOfRange({ displacementCc: 1461, powerHp: 90 }, seeded)).toEqual([]);
    expect(engineFiguresOutOfRange({ displacementCc: 20, powerHp: 90000 }, seeded)).toEqual(["displacementCc", "powerHp"]);
  });
});
