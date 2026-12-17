import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { isSettingKey, settingSchemas } from "@/lib/config/settings";
import { vehicleEnergy } from "@/lib/db/schema/vehicles";
import { normalizeSearchText } from "@/lib/vehicles/search-text";

const DATA_DIR = path.join(import.meta.dirname, "data");

const languageSchema = z.object({
  code: z.string().min(1),
  direction: z.enum(["ltr", "rtl"]),
  active: z.boolean(),
  sortOrder: z.number().int(),
});

const countrySchema = z
  .object({
  code: z.string().length(2),
  currency: z.string().refine((code) => Intl.supportedValuesOf("currency").includes(code), "monnaie ISO 4217 inconnue"),
  vatRatePercent: z.number().min(0),
  platePattern: z.string().refine((pattern) => {
    try {
      new RegExp(pattern);
      return true;
    } catch {
      return false;
    }
  }, "expression régulière invalide"),
  // Exemple affiché à l'automobiliste : doit respecter le format du pays (vérifié ci-dessous).
  plateExample: z.string().min(1).nullable(),
  defaultLanguage: z.string().min(1),
  timezone: z.string().refine((tz) => Intl.supportedValuesOf("timeZone").includes(tz), "fuseau horaire inconnu"),
  active: z.boolean(),
})
  .superRefine((country, ctx) => {
    if (country.plateExample !== null && !new RegExp(country.platePattern).test(country.plateExample)) {
      ctx.addIssue({ code: "custom", path: ["plateExample"], message: `${country.code} : l'exemple de plaque ne respecte pas plate_pattern` });
    }
  });

const settingSchema = z
  .object({ key: z.string(), countryCode: z.string().length(2).nullable(), value: z.unknown() })
  .superRefine((setting, ctx) => {
    if (!isSettingKey(setting.key)) {
      ctx.addIssue({ code: "custom", message: `clé inconnue : ${setting.key} (voir lib/config/settings.ts)` });
      return;
    }
    const parsed = settingSchemas[setting.key].safeParse(setting.value);
    if (!parsed.success) ctx.addIssue({ code: "custom", message: `${setting.key} : ${parsed.error.issues[0]?.message}` });
  });

// Un mot d'énergie doit rester un seul mot après normalisation (la recherche compare mot à mot).
const energyTermsSchema = z.object({
  energy: z.enum(vehicleEnergy.enumValues),
  terms: z.array(
    z.string().refine((term) => /^\S+$/u.test(normalizeSearchText(term)), "un seul mot après normalisation"),
  ),
});

function read<T extends z.ZodType>(file: string, schema: T): z.infer<T>[] {
  const raw: unknown = JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf8"));
  return z.array(schema).parse(raw);
}

/** Mots d'énergie normalisés et dédoublonnés ; un même mot ne peut désigner deux énergies. */
function readEnergyTerms() {
  const terms = new Map<string, (typeof vehicleEnergy.enumValues)[number]>();
  for (const group of read("vehicle-energy-terms.json", energyTermsSchema)) {
    for (const raw of group.terms) {
      const term = normalizeSearchText(raw);
      const existing = terms.get(term);
      if (existing && existing !== group.energy) throw new Error(`Mot d'énergie ambigu : ${term} (${existing}, ${group.energy})`);
      terms.set(term, group.energy);
    }
  }
  return [...terms].map(([term, energy]) => ({ term, energy }));
}

/** Données de référence (langues, pays, paramètres, mots d'énergie), validées. */
export function readSeedData() {
  return {
    energyTerms: readEnergyTerms(),
    languages: read("languages.json", languageSchema),
    countries: read("countries.json", countrySchema),
    settings: read("settings.json", settingSchema),
  };
}
