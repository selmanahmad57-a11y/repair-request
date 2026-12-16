/**
 * Lecture et validation du fichier du catalogue (scripts/catalog/catalog.json).
 * Exigences : clés uniques, toutes les langues du seed pour chaque libellé, références existantes,
 * au moins une pièce probable par symptôme, énergies connues.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { THEME_ICONS } from "@/lib/catalog/icons";
import { vehicleEnergy } from "@/lib/db/schema/vehicles";
import { readSeedData } from "@/scripts/seed/data";

export const CATALOG_FILE = path.join(import.meta.dirname, "..", "catalog.json");

const energy = z.enum(vehicleEnergy.enumValues);
// hardcode-ok: nombre d'exemples par tuile de thème, fixé par la maquette de l'étape « panne » (forme du fichier)
export const THEME_EXAMPLES = 3;
const key = z.string().regex(/^[a-z][a-z0-9_]*$/, "clé : minuscules, chiffres et « _ »");
const text = z.string().trim().min(1);
const synonyms = z.record(z.string(), z.array(text)).default({});

const catalogFileSchema = z.object({
  version: z.number().int(),
  /** Groupes nommés d'énergies (« ice » = thermiques), réutilisés par les entrées. */
  energyGroups: z.record(key, z.array(energy).min(1)),
  systems: z
    .array(
      z.object({
        key,
        /** Icône de la tuile du thème (lib/catalog/icons.ts). */
        icon: z.enum(THEME_ICONS),
        labels: z.record(z.string(), text),
        /** Exemples affichés sur la tuile, par langue (exactement THEME_EXAMPLES). */
        examples: z.record(z.string(), z.array(text).length(THEME_EXAMPLES)),
        synonyms,
      }),
    )
    .min(1),
  items: z.array(
    z.object({
      key,
      system: key,
      labels: z.record(z.string(), text),
      synonyms,
      energies: z.union([key, z.array(energy).min(1)]).optional(),
    }),
  ),
  symptoms: z.array(
    z.object({
      key,
      system: key,
      labels: z.record(z.string(), text),
      items: z.array(key).min(1),
      /** Badge « Urgent » sur la carte du symptôme. */
      urgent: z.boolean().optional(),
      synonyms,
      energies: z.union([key, z.array(energy).min(1)]).optional(),
    }),
  ),
});

export type Energy = z.infer<typeof energy>;

export interface CatalogEntry {
  key: string;
  labels: Record<string, string>;
  synonyms: Record<string, string[]>;
}
export interface ResolvedCatalog {
  version: number;
  languages: string[];
  systems: (CatalogEntry & { icon: (typeof THEME_ICONS)[number]; examples: Record<string, string[]> })[];
  items: (CatalogEntry & { system: string; energies: Energy[] })[];
  symptoms: (CatalogEntry & { system: string; energies: Energy[]; items: string[]; urgent: boolean })[];
}

/** Valide un catalogue déjà lu ; lève une erreur listant tous les problèmes. */
export function resolveCatalog(raw: unknown, languages: string[]): ResolvedCatalog {
  const file = catalogFileSchema.parse(raw);
  const problems: string[] = [];

  const unique = (kind: string, keys: string[]) => {
    const seen = new Set<string>();
    for (const k of keys) {
      if (seen.has(k)) problems.push(`${kind} en double : ${k}`);
      seen.add(k);
    }
    return seen;
  };
  const systemKeys = unique("système", file.systems.map((s) => s.key));
  const itemKeys = unique("pièce", file.items.map((i) => i.key));
  unique("symptôme", file.symptoms.map((s) => s.key));

  const checkLabels = (where: string, labels: Record<string, string>, entrySynonyms: Record<string, string[]> = {}) => {
    for (const language of languages) if (!labels[language]) problems.push(`${where} : libellé manquant en « ${language} »`);
    for (const language of [...Object.keys(labels), ...Object.keys(entrySynonyms)]) {
      if (!languages.includes(language)) problems.push(`${where} : langue inconnue « ${language} »`);
    }
  };
  const energiesOf = (where: string, value: string | Energy[] | undefined): Energy[] => {
    if (value === undefined) return [];
    if (Array.isArray(value)) return [...new Set(value)];
    const group = file.energyGroups[value];
    if (!group) problems.push(`${where} : groupe d'énergies inconnu « ${value} »`);
    return group ?? [];
  };

  for (const system of file.systems) {
    const where = `système ${system.key}`;
    checkLabels(where, system.labels, system.synonyms);
    for (const language of languages) if (!system.examples[language]) problems.push(`${where} : exemples manquants en « ${language} »`);
    for (const language of Object.keys(system.examples)) {
      if (!languages.includes(language)) problems.push(`${where} : langue inconnue « ${language} »`);
    }
  }
  const items = file.items.map((item) => {
    const where = `pièce ${item.key}`;
    checkLabels(where, item.labels, item.synonyms);
    if (!systemKeys.has(item.system)) problems.push(`${where} : système inconnu « ${item.system} »`);
    return { ...item, energies: energiesOf(where, item.energies) };
  });
  const symptoms = file.symptoms.map((symptom) => {
    const where = `symptôme ${symptom.key}`;
    checkLabels(where, symptom.labels, symptom.synonyms);
    if (!systemKeys.has(symptom.system)) problems.push(`${where} : système inconnu « ${symptom.system} »`);
    for (const item of symptom.items) if (!itemKeys.has(item)) problems.push(`${where} : pièce inconnue « ${item} »`);
    if (new Set(symptom.items).size !== symptom.items.length) problems.push(`${where} : pièce répétée`);
    return { ...symptom, urgent: symptom.urgent ?? false, energies: energiesOf(where, symptom.energies) };
  });

  if (problems.length > 0) throw new Error(`Catalogue invalide :\n- ${problems.join("\n- ")}`);
  return { version: file.version, languages, systems: file.systems, items, symptoms };
}

/** Catalogue du dépôt, validé contre les langues du seed. */
export function readCatalog(): ResolvedCatalog {
  const languages = readSeedData().languages.map((language) => language.code);
  return resolveCatalog(JSON.parse(readFileSync(CATALOG_FILE, "utf8")), languages);
}
