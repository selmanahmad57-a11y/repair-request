import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { redactPersonalData } from "@/lib/text/redact";
import { ENERGIES } from "@/lib/vehicles/selection";

/**
 * S13 — jeu de test de qualité de l'analyse IA (tests/ai-quality/descriptions.json). Préparé à l'avance, exécuté
 * seulement une fois le compte Google Cloud créé. Ce test vérifie le jeu lui-même, jamais l'IA.
 */
const LANGUAGES = ["fr", "en", "ar", "pt"] as const;
/** Catégories de véhicule du paramètre vehicle.types (données de référence). */
const VEHICLE_TYPES = (JSON.parse(readFileSync("scripts/seed/data/settings.json", "utf8")) as { key: string; value: unknown }[]).find(
  (setting) => setting.key === "vehicle.types",
)?.value as string[];
const caseSchema = z.object({
  id: z.string().regex(/^(fr|en|ar|pt)-\d{2}$/),
  language: z.enum(LANGUAGES),
  vehicle: z.object({ energy: z.enum(ENERGIES), vehicleType: z.string().refine((type) => VEHICLE_TYPES.includes(type)) }),
  text: z.string().min(1),
  tags: z.array(z.enum(["typo", "vague", "dialect", "arabizi", "pt-BR"])),
  expected: z.object({
    status: z.enum(["analyzed", "to_clarify"]),
    detectedLanguage: z.enum(LANGUAGES),
    anyOfKeys: z.array(z.string().regex(/^(item|symptom):[a-z0-9_]+$/)),
    urgency: z.enum(["low", "medium", "high"]).optional(),
  }),
});
const dataset = z
  .object({ version: z.number().int(), description: z.string(), cases: z.array(caseSchema) })
  .parse(JSON.parse(readFileSync("tests/ai-quality/descriptions.json", "utf8")));

type Entry = { key: string; energies?: string };
const catalog = JSON.parse(readFileSync("scripts/catalog/catalog.json", "utf8")) as {
  energyGroups: Record<string, string[]>;
  items: Entry[];
  symptoms: Entry[];
};
const entries = new Map<string, Entry>([
  ...catalog.items.map((item): [string, Entry] => [`item:${item.key}`, item]),
  ...catalog.symptoms.map((symptom): [string, Entry] => [`symptom:${symptom.key}`, symptom]),
]);
const appliesTo = (entry: Entry, energy: string) =>
  !entry.energies || (catalog.energyGroups[entry.energies] ?? [entry.energies]).includes(energy);
const { cases } = dataset;
const FRANCE_PLATE = JSON.parse(readFileSync("scripts/seed/data/countries.json", "utf8"))[0].platePattern as string;

describe("S13 — jeu de test de qualité de l'IA (non exécuté)", () => {
  it("100 descriptions, 25 par langue, identifiants uniques, langue attendue = langue du cas", () => {
    expect(cases).toHaveLength(100);
    for (const language of LANGUAGES) expect(cases.filter((c) => c.language === language), language).toHaveLength(25);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    for (const c of cases) {
      expect(c.id.startsWith(`${c.language}-`), c.id).toBe(true);
      expect(c.expected.detectedLanguage, c.id).toBe(c.language);
    }
  });

  it("clés attendues : présentes dans le catalogue et applicables à l'énergie du véhicule", () => {
    for (const c of cases) {
      for (const key of c.expected.anyOfKeys) {
        const entry = entries.get(key);
        expect(entry, `${c.id} ${key}`).toBeDefined();
        expect(appliesTo(entry!, c.vehicle.energy), `${c.id} ${key} (${c.vehicle.energy})`).toBe(true);
      }
    }
  });

  it("descriptions analysables : au moins une clé attendue et une urgence ; floues : « à préciser »", () => {
    for (const c of cases) {
      if (c.expected.status === "analyzed") {
        expect(c.expected.anyOfKeys.length, c.id).toBeGreaterThan(0);
        expect(c.expected.urgency, c.id).toBeDefined();
      } else {
        expect(c.expected.urgency, c.id).toBeUndefined();
      }
      expect(c.tags.includes("vague"), c.id).toBe(c.expected.status === "to_clarify");
    }
  });

  it("couvre les fautes de frappe et les descriptions floues dans chaque langue", () => {
    for (const language of LANGUAGES) {
      const own = cases.filter((c) => c.language === language);
      expect(own.filter((c) => c.tags.includes("vague")).length, language).toBeGreaterThanOrEqual(3);
      expect(own.filter((c) => c.tags.includes("typo") || c.tags.includes("dialect")).length, language).toBeGreaterThanOrEqual(5);
    }
  });

  it("aucune donnée personnelle (e-mail, téléphone, plaque) : le texte peut être envoyé à l'IA tel quel", () => {
    for (const c of cases) expect(redactPersonalData(c.text, FRANCE_PLATE), c.id).toBe(c.text);
  });
});
