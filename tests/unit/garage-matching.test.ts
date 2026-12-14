import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { settingSchemas } from "@/lib/config/settings";
import { CERTIFICATIONS, SPECIALTIES, VEHICLE_TYPES } from "@/lib/garages/capabilities";
import { distanceKm } from "@/lib/garages/distance";
import {
  coversIssue,
  matchGarages,
  specialtiesOf,
  type CatalogRefs,
  type GarageCapabilities,
  type MatchRequest,
} from "@/lib/garages/matching";
import { ENERGIES } from "@/lib/vehicles/selection";
import { readSeedData } from "@/scripts/seed/data";

type RawCatalog = {
  systems: { key: string }[];
  items: { key: string; system: string }[];
  symptoms: { key: string; system: string; items: string[] }[];
};
const raw = JSON.parse(readFileSync("scripts/catalog/catalog.json", "utf8")) as RawCatalog;
const catalog: CatalogRefs = {
  items: new Map(raw.items.map((item) => [item.key, item.system])),
  symptoms: new Map(raw.symptoms.map((symptom) => [symptom.key, { system: symptom.system, items: symptom.items }])),
};
const setting = <K extends keyof typeof settingSchemas>(key: K) =>
  settingSchemas[key].parse(readSeedData().settings.find((s) => s.key === key)?.value) as ReturnType<(typeof settingSchemas)[K]["parse"]>;
const specialties = setting("garage.specialties");

/** Toutes les pièces du catalogue : un garage « qui fait tout » côté prestations. */
const everything = new Set(raw.items.map((item) => item.key));

function garage(id: number, overrides: Partial<GarageCapabilities> = {}): GarageCapabilities {
  return {
    id,
    kind: "general",
    specialties: [],
    acceptedEnergies: ENERGIES,
    acceptedVehicleTypes: VEHICLE_TYPES,
    serviceItems: everything,
    brandMakeIds: [],
    distanceKm: id,
    ...overrides,
  };
}
const request = (overrides: Partial<MatchRequest> = {}): MatchRequest => ({
  energy: "diesel",
  vehicleType: "car",
  makeId: 1,
  issues: ["item:brake_pads_front"],
  ...overrides,
});
const ids = (matches: { garage: { id: number } }[]) => matches.map((m) => m.garage.id);

describe("F4 — garages proposés : énergies et types de véhicules acceptés", () => {
  it("une voiture électrique n'est JAMAIS proposée à un garage qui n'accepte pas l'électrique", () => {
    const noElectric = (["petrol", "diesel", "hybrid", "lpg"] as const).slice();
    const garages = [
      garage(1, { acceptedEnergies: noElectric }),
      garage(2, { acceptedEnergies: noElectric, kind: "specialist", specialties: ["ev_hybrid"] }),
      garage(3, { acceptedEnergies: ["electric"] }),
      garage(4),
      // Profil jamais enregistré : jamais proposé.
      garage(5, { acceptedEnergies: null }),
    ];
    // Pour toutes les pannes du catalogue, même celles que les garages 1 et 2 couvriraient.
    for (const issue of [...raw.items.map((i) => `item:${i.key}`), ...raw.symptoms.map((s) => `symptom:${s.key}`), null]) {
      const proposed = ids(matchGarages(request({ energy: "electric", issues: [issue] }), garages, catalog, specialties));
      expect(proposed, String(issue)).not.toContain(1);
      expect(proposed, String(issue)).not.toContain(2);
    }
    expect(ids(matchGarages(request({ energy: "electric" }), garages, catalog, specialties))).toEqual([3, 4]);
  });

  it("type de véhicule : un camping-car n'est proposé qu'aux garages qui l'acceptent", () => {
    const garages = [garage(1, { acceptedVehicleTypes: ["car", "van"] }), garage(2, { acceptedVehicleTypes: ["motorhome"] }), garage(3)];
    expect(ids(matchGarages(request({ vehicleType: "motorhome" }), garages, catalog, specialties))).toEqual([2, 3]);
    // Demande ancienne sans type : pas de filtre sur le type.
    expect(ids(matchGarages(request({ vehicleType: null }), garages, catalog, specialties))).toEqual([1, 2, 3]);
  });

  it("profil jamais enregistré (type, énergies ou types de véhicules absents) : jamais proposé, pour aucune panne", () => {
    const incomplete = [
      garage(1, { kind: null }),
      garage(2, { acceptedEnergies: null }),
      garage(3, { acceptedVehicleTypes: null }),
      garage(4, { kind: null, acceptedEnergies: null, acceptedVehicleTypes: null }),
    ];
    for (const issue of [...raw.items.map((i) => `item:${i.key}`), ...raw.symptoms.map((s) => `symptom:${s.key}`), null]) {
      for (const vehicleType of [...VEHICLE_TYPES, null]) {
        expect(matchGarages(request({ issues: [issue], vehicleType }), incomplete, catalog, specialties), String(issue)).toEqual([]);
      }
    }
  });
});

describe("F4 — généralistes et spécialistes", () => {
  const injection = garage(10, { kind: "specialist", specialties: ["injection"] });
  const bodywork = garage(11, { kind: "specialist", specialties: ["bodywork"] });

  it("une demande de carrosserie n'est JAMAIS proposée à un spécialiste des injecteurs, même s'il a coché ces prestations", () => {
    const bodyIssues = [
      ...specialties.bodywork!.filter((e) => e.startsWith("item:") || e.startsWith("symptom:")),
      "item:bumper",
      "symptom:bumper_damaged",
      "symptom:scratch_or_dent",
      "item:dent_repair",
      "item:scratch_repair",
    ];
    for (const issue of bodyIssues) {
      expect(coversIssue(injection, issue, catalog, specialties), issue).toBe(false);
      expect(ids(matchGarages(request({ issues: [issue] }), [injection, bodywork], catalog, specialties)), issue).toEqual([11]);
    }
    // Ni dans une demande à plusieurs pannes de carrosserie, ni pour une panne « à préciser ».
    expect(ids(matchGarages(request({ issues: ["item:bumper", "symptom:scratch_or_dent", null] }), [injection], catalog, specialties))).toEqual([]);
  });

  it("un spécialiste ne reçoit que ses domaines ; un généraliste reçoit tout ce qu'il propose ; « à préciser » → généralistes", () => {
    expect(coversIssue(injection, "symptom:injector_fault", catalog, specialties)).toBe(true);
    expect(coversIssue(injection, "item:high_pressure_pump", catalog, specialties)).toBe(true);
    expect(coversIssue(injection, "item:brake_pads_front", catalog, specialties)).toBe(false);
    expect(coversIssue(garage(1), "item:brake_pads_front", catalog, specialties)).toBe(true);
    expect(coversIssue(garage(1), null, catalog, specialties)).toBe(true);
    expect(coversIssue(bodywork, null, catalog, specialties)).toBe(false);
  });

  it("il faut aussi proposer la prestation (pièce, ou pièce probable du symptôme)", () => {
    const tyresOnly = garage(1, { serviceItems: new Set(["tyres", "tyre_puncture"]) });
    expect(coversIssue(tyresOnly, "item:brake_pads_front", catalog, specialties)).toBe(false);
    expect(coversIssue(tyresOnly, "symptom:flat_tyre", catalog, specialties)).toBe(true);
  });

  it("domaines : par entrée, par système (« system:air_conditioning ») ou par pièce probable d'un symptôme", () => {
    expect(specialtiesOf("symptom:turbo_no_boost", catalog, specialties)).toEqual(["turbo"]);
    expect(specialtiesOf("item:ac_recharge", catalog, specialties)).toContain("air_conditioning");
    expect(specialtiesOf("symptom:loss_of_power", catalog, specialties)).toEqual(expect.arrayContaining(["injection", "turbo"]));
    expect(specialtiesOf("item:brake_pads_front", catalog, specialties)).toEqual([]);
  });
});

describe("F4 — demande à plusieurs pannes : couverture et tri", () => {
  it("proposé s'il couvre au moins une panne, avec ce qu'il couvre (« couvre 1 sur 2 »)", () => {
    const issues = ["item:brake_pads_front", "symptom:turbo_no_boost"];
    const turbo = garage(1, { kind: "specialist", specialties: ["turbo"] });
    const brakesOnly = garage(2, { serviceItems: new Set(["brake_pads_front"]) });
    const both = garage(3);
    const none = garage(4, { serviceItems: new Set(["tyres"]) });
    const matches = matchGarages(request({ issues }), [turbo, brakesOnly, both, none], catalog, specialties);
    expect(matches.map((m) => ({ id: m.garage.id, covered: m.covered, total: m.total }))).toEqual([
      { id: 1, covered: [1], total: 2 }, // spécialiste du domaine demandé : en premier
      { id: 3, covered: [0, 1], total: 2 },
      { id: 2, covered: [0], total: 2 },
    ]);
  });

  it("les spécialistes du domaine demandé passent en premier, même plus loin", () => {
    const near = garage(1, { distanceKm: 1 });
    const far = garage(2, { kind: "specialist", specialties: ["automatic_gearbox"], distanceKm: 30 });
    expect(ids(matchGarages(request({ issues: ["symptom:automatic_gearbox_slipping"] }), [near, far], catalog, specialties))).toEqual([2, 1]);
  });

  it("marques de spécialité : passent devant à couverture égale, sans exclure les autres", () => {
    const near = garage(1, { distanceKm: 2 });
    const brand = garage(2, { brandMakeIds: [7], distanceKm: 9 });
    expect(ids(matchGarages(request({ makeId: 7 }), [near, brand], catalog, specialties))).toEqual([2, 1]);
    expect(ids(matchGarages(request({ makeId: 8 }), [near, brand], catalog, specialties))).toEqual([1, 2]);
  });
});

describe("paramètres et catalogue", () => {
  it("chaque entrée des domaines existe dans le catalogue ; listes proposées connues du code", () => {
    const known = new Set([
      ...raw.systems.map((s) => `system:${s.key}`),
      ...raw.items.map((i) => `item:${i.key}`),
      ...raw.symptoms.map((s) => `symptom:${s.key}`),
    ]);
    for (const entry of Object.values(specialties).flat()) expect(known, entry).toContain(entry);
    expect(Object.keys(specialties).every((key) => (SPECIALTIES as readonly string[]).includes(key))).toBe(true);
    expect(setting("vehicle.types").every((type) => (VEHICLE_TYPES as readonly string[]).includes(type))).toBe(true);
    expect(setting("garage.certifications").every((c) => (CERTIFICATIONS as readonly string[]).includes(c))).toBe(true);
    expect(ENERGIES).toEqual(["petrol", "diesel", "hybrid", "electric", "lpg"]);
  });

  it("le catalogue couvre carrosserie, injection, turbo, boîte automatique et vitrage (pièces et symptômes)", () => {
    for (const [domain, keys] of Object.entries({
      bodywork: ["item:dent_repair", "item:scratch_repair", "item:bumper", "symptom:scratch_or_dent", "symptom:bumper_damaged"],
      injection: ["item:injectors", "item:high_pressure_pump", "symptom:injector_fault", "symptom:fuel_pressure_fault"],
      turbo: ["item:turbo", "item:turbo_actuator", "symptom:turbo_whistle", "symptom:turbo_no_boost"],
      automatic_gearbox: ["item:automatic_gearbox", "item:automatic_gearbox_mechatronics", "symptom:automatic_gearbox_jerks", "symptom:automatic_gearbox_slipping"],
      glazing: ["item:windscreen", "item:side_window", "item:windscreen_calibration", "symptom:windscreen_crack", "symptom:broken_window"],
    })) {
      for (const key of keys) expect(specialtiesOf(key, catalog, specialties), key).toContain(domain);
    }
  });

  it("distance (haversine) : Angers → Nantes ≈ 80 km", () => {
    expect(distanceKm({ latitude: 47.4784, longitude: -0.5632 }, { latitude: 47.2184, longitude: -1.5536 })).toBeCloseTo(79.6, 0);
  });
});
