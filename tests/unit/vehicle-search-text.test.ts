import { describe, expect, it } from "vitest";
import type { Energy } from "@/lib/vehicles/selection";
import {
  containsAllNumbers,
  isOneEditAway,
  normalizeSearchText,
  parseVehicleQuery,
  vehicleSearchText,
} from "@/lib/vehicles/search-text";

const TERMS = new Map<string, Energy>([
  ["diesel", "diesel"],
  ["gazole", "diesel"],
  ["dci", "diesel"],
  ["ديزل", "diesel"],
  ["essence", "petrol"],
  ["electrique", "electric"],
]);

const OPTIONS = { typoMinLength: 5 };

describe("normalizeSearchText", () => {
  it("retire accents, casse et ponctuation", () => {
    expect(normalizeSearchText("Mégane E-Tech")).toBe("megane e tech");
    expect(normalizeSearchText("Škoda Octavia")).toBe("skoda octavia");
  });
  it("convertit les chiffres romains isolés", () => {
    expect(normalizeSearchText("Clio IV")).toBe("clio 4");
    expect(normalizeSearchText("Clio V6")).toBe("clio v6");
  });
  it("retire les signes diacritiques arabes", () => {
    expect(normalizeSearchText("دِيزِل")).toBe("ديزل");
  });
});

describe("parseVehicleQuery", () => {
  it("sépare véhicule, énergie et nombres", () => {
    expect(parseVehicleQuery("clio 4 diesel", TERMS, OPTIONS)).toEqual({ text: "clio 4", energy: "diesel", numbers: ["4"] });
  });
  it("reconnaît les codes moteur et ignore cylindrée et puissance", () => {
    expect(parseVehicleQuery("Clio IV 1.5 dCi 90ch", TERMS, OPTIONS)).toEqual({ text: "clio 4", energy: "diesel", numbers: ["4"] });
  });
  it("reconnaît l'énergie en arabe et avec accents", () => {
    expect(parseVehicleQuery("208 ديزل", TERMS, OPTIONS).energy).toBe("diesel");
    expect(parseVehicleQuery("Zoé électrique", TERMS, OPTIONS)).toMatchObject({ text: "zoe", energy: "electric" });
  });
  it("tolère une faute de frappe sur un mot d'énergie assez long", () => {
    expect(parseVehicleQuery("clio 4 disel", TERMS, OPTIONS)).toMatchObject({ text: "clio 4", energy: "diesel" });
    expect(parseVehicleQuery("clio 4 dieesl", TERMS, OPTIONS).energy).toBe("diesel");
    expect(parseVehicleQuery("clio dc", TERMS, OPTIONS)).toMatchObject({ text: "clio dc", energy: null });
  });
  it("sans énergie", () => {
    expect(parseVehicleQuery("peugeot 208", TERMS, OPTIONS)).toEqual({ text: "peugeot 208", energy: null, numbers: ["208"] });
  });
});

describe("isOneEditAway", () => {
  it("compte une seule opération", () => {
    expect(isOneEditAway("diesel", "disel")).toBe(true);
    expect(isOneEditAway("diesel", "dieesl")).toBe(true);
    expect(isOneEditAway("diesel", "diesels")).toBe(true);
    expect(isOneEditAway("diesel", "dizel")).toBe(false);
    expect(isOneEditAway("essence", "esence")).toBe(true);
  });
});

describe("index", () => {
  it("construit le texte sans répéter le modèle", () => {
    expect(vehicleSearchText("Renault", "Clio", "Clio IV")).toBe("renault clio 4");
    expect(vehicleSearchText("Peugeot", "208", null)).toBe("peugeot 208");
    expect(vehicleSearchText("Renault", "Espace", "Grand Espace")).toBe("renault espace grand espace");
  });
  it("vérifie les nombres comme mots entiers", () => {
    expect(containsAllNumbers("renault clio 4", ["4"])).toBe(true);
    expect(containsAllNumbers("peugeot 2008", ["208"])).toBe(false);
  });
});
