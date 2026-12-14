import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { settingSchemas } from "@/lib/config/settings";
import { safetyTopics } from "@/lib/safety/alerts";
import { readSeedData } from "@/scripts/seed/data";

const alerts = settingSchemas["safety.alerts"].parse(readSeedData().settings.find((s) => s.key === "safety.alerts")?.value);

describe("F2, F3 — alertes de sécurité (freinage, direction, pneus)", () => {
  it("un système entier, une pièce ou un symptôme déclenchent leur thème ; ordre stable, sans doublon", () => {
    expect(safetyTopics([{ key: "item:brake_pads_front", systemKey: "brakes" }], alerts)).toEqual(["brakes"]);
    expect(safetyTopics([{ key: "symptom:heavy_steering", systemKey: "steering_suspension" }], alerts)).toEqual(["steering"]);
    expect(safetyTopics([{ key: "symptom:flat_tyre", systemKey: "steering_suspension" }], alerts)).toEqual(["tyres"]);
    expect(
      safetyTopics(
        [
          { key: "symptom:tyre_bulge", systemKey: "steering_suspension" },
          { key: "symptom:brake_noise", systemKey: "brakes" },
          { key: "symptom:soft_brake_pedal", systemKey: "brakes" },
        ],
        alerts,
      ),
    ).toEqual(["brakes", "tyres"]);
  });

  it("rien pour le reste de la suspension, l'entretien ou la carrosserie", () => {
    for (const key of ["item:shock_absorbers", "symptom:suspension_squeak", "item:oil_change", "item:seasonal_tyres"]) {
      expect(safetyTopics([{ key, systemKey: key === "item:oil_change" ? "maintenance" : "steering_suspension" }], alerts)).toEqual([]);
    }
  });

  it("toutes les entrées du paramètre existent dans le catalogue", () => {
    const catalog = JSON.parse(readFileSync("scripts/catalog/catalog.json", "utf8")) as Record<"systems" | "items" | "symptoms", { key: string }[]>;
    const known = new Set([
      ...catalog.systems.map((s) => `system:${s.key}`),
      ...catalog.items.map((i) => `item:${i.key}`),
      ...catalog.symptoms.map((s) => `symptom:${s.key}`),
    ]);
    for (const key of Object.values(alerts).flat()) expect(known, key).toContain(key);
  });
});
