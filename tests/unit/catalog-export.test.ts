import { describe, expect, it } from "vitest";
import { mergeAdminEntries, type AdminCatalogEntry, type CatalogFile } from "@/scripts/catalog/lib/export";

const labels = (base: string) => ({ fr: `${base} fr`, en: `${base} en`, pt: `${base} pt`, ar: `${base} ar` });

const file: CatalogFile = {
  version: 2,
  energyGroups: { diesel: ["diesel"], gasoil: ["diesel"], electrified: ["hybrid", "electric"] },
  systems: [{ key: "engine", labels: { fr: "Moteur", en: "Engine", pt: "Motor", ar: "المحرك" } }],
  items: [
    { key: "egr_valve", system: "engine", labels: labels("EGR"), synonyms: { fr: ["egr"] }, energies: "diesel" },
    { key: "turbo", system: "engine", labels: labels("Turbo"), synonyms: {}, energies: "gasoil" },
  ],
  symptoms: [{ key: "black_smoke", system: "engine", labels: labels("Fumée"), items: ["egr_valve", "turbo"], synonyms: {} }],
};

const entry = (overrides: Partial<AdminCatalogEntry>): AdminCatalogEntry => ({
  type: "item",
  key: "egr_valve",
  system: "engine",
  active: true,
  labels: labels("EGR"),
  synonyms: { fr: ["egr"], en: [] },
  energies: ["diesel"],
  items: [],
  urgent: false,
  ...overrides,
});

describe("catalog:export — entrées de l'administration réécrites dans catalog.json", () => {
  it("aucune différence : fichier inchangé, même version (notation des énergies conservée)", () => {
    const { file: next, report } = mergeAdminEntries(file, [entry({}), entry({ key: "turbo", labels: labels("Turbo"), synonyms: {} })]);
    expect(report).toEqual({ added: [], updated: [], removed: [], droppedLinks: [] });
    expect(next).toEqual(file);
  });

  it("modifiée : remplacée à sa place, langues dans l'ordre du fichier, groupe d'énergies retrouvé", () => {
    const { file: next, report } = mergeAdminEntries(file, [
      entry({
        labels: { ar: "EGR ar", pt: "EGR pt", fr: "EGR fr", en: "EGR en" },
        synonyms: { ar: ["إي جي آر"], fr: ["egr", "vanne egr"] },
        energies: ["electric", "hybrid"],
      }),
    ]);
    expect(report.updated).toEqual(["egr_valve"]);
    expect(next.version).toBe(3);
    expect(next.items[0]).toEqual({
      key: "egr_valve",
      system: "engine",
      labels: { fr: "EGR fr", en: "EGR en", pt: "EGR pt", ar: "EGR ar" },
      synonyms: { fr: ["egr", "vanne egr"], ar: ["إي جي آر"] },
      energies: "electrified",
    });
    expect(Object.keys(next.items[0]!.labels)).toEqual(["fr", "en", "pt", "ar"]);
  });

  it("nouvelle : ajoutée à la fin ; énergies hors groupe en liste ; symptôme avec ses pièces", () => {
    const { file: next, report } = mergeAdminEntries(file, [
      entry({ key: "intercooler", labels: labels("Échangeur"), synonyms: {}, energies: ["petrol", "diesel"] }),
      entry({ type: "symptom", key: "whistle", labels: labels("Sifflement"), synonyms: {}, energies: [], items: ["turbo", "intercooler"], urgent: true }),
    ]);
    expect(report.added).toEqual(["intercooler", "whistle"]);
    expect(next.items.at(-1)).toMatchObject({ key: "intercooler", energies: ["diesel", "petrol"] });
    expect(next.symptoms.at(-1)).toEqual({
      key: "whistle",
      system: "engine",
      labels: { fr: "Sifflement fr", en: "Sifflement en", pt: "Sifflement pt", ar: "Sifflement ar" },
      items: ["turbo", "intercooler"],
      urgent: true,
      synonyms: {},
    });
    expect(next.items[0]).toBe(file.items[0]);
  });

  it("inactive : retirée du fichier, et des pièces probables des symptômes", () => {
    const { file: next, report } = mergeAdminEntries(file, [entry({ key: "turbo", active: false })]);
    expect(report.removed).toEqual(["turbo"]);
    expect(report.droppedLinks).toEqual(["black_smoke → turbo"]);
    expect(next.items.map((i) => i.key)).toEqual(["egr_valve"]);
    expect(next.symptoms[0]?.items).toEqual(["egr_valve"]);
    expect(file.items).toHaveLength(2);
  });
});
