import { describe, expect, it } from "vitest";
import { parseVehicleSelection, UNKNOWN_GENERATION } from "@/lib/vehicles/selection";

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
