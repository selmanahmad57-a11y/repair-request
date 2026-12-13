import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { isSettingKey, settingSchemas } from "@/lib/config/settings";

const DATA_DIR = path.join(import.meta.dirname, "data");

const languageSchema = z.object({
  code: z.string().min(1),
  direction: z.enum(["ltr", "rtl"]),
  active: z.boolean(),
  sortOrder: z.number().int(),
});

const countrySchema = z.object({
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
  defaultLanguage: z.string().min(1),
  timezone: z.string().refine((tz) => Intl.supportedValuesOf("timeZone").includes(tz), "fuseau horaire inconnu"),
  active: z.boolean(),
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

function read<T extends z.ZodType>(file: string, schema: T): z.infer<T>[] {
  const raw: unknown = JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf8"));
  return z.array(schema).parse(raw);
}

/** Données de référence (langues, pays, paramètres), validées. */
export function readSeedData() {
  return {
    languages: read("languages.json", languageSchema),
    countries: read("countries.json", countrySchema),
    settings: read("settings.json", settingSchema),
  };
}
