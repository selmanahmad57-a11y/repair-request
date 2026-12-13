import { describe, expect, it } from "vitest";
import { settingSchemas } from "@/lib/config/settings";
import { readSeedData } from "@/scripts/seed/data";

describe("données de référence (seed)", () => {
  const data = readSeedData();

  it("sont valides", () => {
    expect(data.languages.length).toBeGreaterThan(0);
  });

  it("déclarent une valeur globale ou par pays pour chaque paramètre", () => {
    const keys = new Set(data.settings.map((s) => s.key));
    expect([...keys].sort()).toEqual(Object.keys(settingSchemas).sort());
  });

  it("utilisent des langues par défaut déclarées", () => {
    const codes = data.languages.map((l) => l.code);
    for (const country of data.countries) expect(codes).toContain(country.defaultLanguage);
  });

  it("valident les plaques françaises (SIV et ancien format)", () => {
    const france = data.countries.find((c) => c.code === "FR");
    const pattern = new RegExp(france?.platePattern ?? "$^");
    for (const plate of ["AB-123-CD", "AB123CD", "1234 AB 49", "123 ABC 2A"]) expect(pattern.test(plate)).toBe(true);
    for (const plate of ["AB-12-CD", "hello", "AB-123-CD-1"]) expect(pattern.test(plate)).toBe(false);
  });
});
