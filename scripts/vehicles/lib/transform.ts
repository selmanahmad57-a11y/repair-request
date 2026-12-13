/**
 * Transformations pures du référentiel véhicules (sans réseau ni base) :
 * lignes Wikidata / ADEME → structure normalisée marque › modèle › génération › version.
 */
import { createHash } from "node:crypto";

export const ENERGIES = ["petrol", "diesel", "hybrid", "electric", "lpg"] as const;
export type Energy = (typeof ENERGIES)[number];

export interface SnapshotVariant {
  externalId: string;
  label: string;
  energy: Energy;
  displacementCc: number | null;
  powerKw: number | null;
}

export interface SnapshotGeneration {
  externalId: string;
  name: string;
  yearStart: number | null;
  yearEnd: number | null;
  variants: SnapshotVariant[];
}

export interface SnapshotModel {
  externalId: string;
  source: "wikidata" | "ademe";
  name: string;
  yearStart: number | null;
  yearEnd: number | null;
  generations: SnapshotGeneration[];
  /** Versions rattachées au modèle quand il n'a pas de génération connue. */
  variants: SnapshotVariant[];
}

export interface SnapshotMake {
  key: string;
  name: string;
  sortOrder: number;
  models: SnapshotModel[];
}

// ---------------------------------------------------------------------------
// Texte
// ---------------------------------------------------------------------------

/** Minuscules, sans accents ni ponctuation : « Mégane E-Tech » → « meganeetech ». */
export function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Retire le nom de la marque en tête du libellé : « Renault Clio IV » → « Clio IV ». */
export function stripBrand(label: string, brandNames: readonly string[]): string {
  const trimmed = label.trim();
  for (const brand of [...brandNames].sort((a, b) => b.length - a.length)) {
    const pattern = new RegExp(`^${brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s-]+`, "i");
    if (pattern.test(trimmed)) {
      const rest = trimmed.replace(pattern, "").trim();
      if (rest) return rest;
    }
  }
  return trimmed;
}

/**
 * Casse lisible pour les libellés ADEME en majuscules : « MEGANE E-TECH » → « Megane E-Tech ».
 * Seuls les mots entièrement en majuscules sont transformés ; ceux contenant un chiffre, courts
 * ou déjà en casse mixte (« ID.3 », « GT », « MX-30 », « dCi ») restent inchangés.
 */
export function readableCase(value: string): string {
  return value
    .trim()
    .split(/\s+/)
    .map((word) =>
      /\d/.test(word) || word.length <= 2 || /\p{Ll}/u.test(word)
        ? word
        : word
            .toLowerCase()
            .replace(/(^|[-/])(\p{L})/gu, (_, sep: string, letter: string) => sep + letter.toUpperCase()),
    )
    .join(" ");
}

// ---------------------------------------------------------------------------
// Wikidata
// ---------------------------------------------------------------------------

export interface SparqlBinding {
  [variable: string]: { type: string; value: string } | undefined;
}

export interface WikidataItem {
  id: string;
  labelFr: string | null;
  labelEn: string | null;
  series: Set<string>;
  brands: Set<string>;
  startYears: number[];
  endYears: number[];
  excluded: boolean;
}

const entityId = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1);

/** « +2012-00-00T00:00:00Z » → 2012. */
export function wikidataYear(value: string | undefined): number | null {
  if (!value) return null;
  const match = /^([+-]?\d{1,4})-/.exec(value);
  return match?.[1] ? Number(match[1]) : null;
}

/** Regroupe les lignes SPARQL (une par combinaison de valeurs) en un objet par élément. */
export function collectWikidataItems(bindings: readonly SparqlBinding[]): Map<string, WikidataItem> {
  const items = new Map<string, WikidataItem>();
  for (const row of bindings) {
    const uri = row.m?.value;
    if (!uri) continue;
    const id = entityId(uri);
    let item = items.get(id);
    if (!item) {
      item = {
        id,
        labelFr: null,
        labelEn: null,
        series: new Set(),
        brands: new Set(),
        startYears: [],
        endYears: [],
        excluded: false,
      };
      items.set(id, item);
    }
    item.labelFr ??= row.fr?.value ?? null;
    item.labelEn ??= row.en?.value ?? null;
    if (row.series) item.series.add(entityId(row.series.value));
    if (row.brandOf) item.brands.add(entityId(row.brandOf.value));
    if (row.excl) item.excluded = true;
    for (const key of ["y1", "y2", "y3", "y4"]) {
      const year = wikidataYear(row[key]?.value);
      if (year !== null && !item.startYears.includes(year)) item.startYears.push(year);
    }
    for (const key of ["e1", "e2", "e3"]) {
      const year = wikidataYear(row[key]?.value);
      if (year !== null && !item.endYears.includes(year)) item.endYears.push(year);
    }
  }
  return items;
}

const minOrNull = (values: number[]) => (values.length ? Math.min(...values) : null);
const maxOrNull = (values: number[]) => (values.length ? Math.max(...values) : null);

/** Encore susceptible de rouler : fin inconnue ou postérieure à minYear. */
function stillOnRoad(start: number | null, end: number | null, minYear: number): boolean {
  if (end !== null) return end >= minYear;
  return start === null || start >= minYear;
}

export interface BrandContext {
  key: string;
  name: string;
  wikidataIds: readonly string[];
}

/**
 * Construit les modèles d'une marque à partir des éléments Wikidata :
 * - un élément référencé comme « série » (P179) par d'autres devient un modèle, ses membres des générations ;
 * - un élément sans série est un modèle sans génération ;
 * - exclus : concept-cars, voitures de course, éléments d'une autre marque, véhicules sortis avant minYear.
 */
export function buildWikidataModels(
  items: Map<string, WikidataItem>,
  brand: BrandContext,
  seriesLabels: Map<string, { labelFr: string | null; labelEn: string | null }>,
  minYear: number,
): SnapshotModel[] {
  const brandIds = new Set(brand.wikidataIds);
  const belongs = (item: WikidataItem) =>
    !item.excluded && (item.brands.size === 0 || [...item.brands].some((b) => brandIds.has(b)));
  const label = (it: { labelFr: string | null; labelEn: string | null }, fallback: string) =>
    stripBrand(it.labelFr ?? it.labelEn ?? fallback, [brand.name]);

  const kept = [...items.values()].filter(belongs);
  const seriesIds = new Set(kept.flatMap((item) => [...item.series]));
  const models = new Map<string, SnapshotModel>();

  for (const item of kept) {
    if (item.series.size > 0) continue;
    if (seriesIds.has(item.id)) {
      models.set(item.id, {
        externalId: `wd:${item.id}`,
        source: "wikidata",
        name: label(item, item.id),
        yearStart: null,
        yearEnd: null,
        generations: [],
        variants: [],
      });
      continue;
    }
    const start = minOrNull(item.startYears);
    const end = maxOrNull(item.endYears);
    if (!stillOnRoad(start, end, minYear)) continue;
    models.set(item.id, {
      externalId: `wd:${item.id}`,
      source: "wikidata",
      name: label(item, item.id),
      yearStart: start,
      yearEnd: end,
      generations: [],
      variants: [],
    });
  }

  for (const item of kept) {
    const [seriesId] = [...item.series].sort();
    if (!seriesId) continue;
    const start = minOrNull(item.startYears);
    const end = maxOrNull(item.endYears);
    if (!stillOnRoad(start, end, minYear)) continue;
    let model = models.get(seriesId);
    if (!model) {
      const series = seriesLabels.get(seriesId) ?? items.get(seriesId);
      if (!series) continue;
      model = {
        externalId: `wd:${seriesId}`,
        source: "wikidata",
        name: label(series, seriesId),
        yearStart: null,
        yearEnd: null,
        generations: [],
        variants: [],
      };
      models.set(seriesId, model);
    }
    model.generations.push({
      externalId: `wd:${item.id}`,
      name: label(item, item.id),
      yearStart: start,
      yearEnd: end,
      variants: [],
    });
  }

  // Années d'un modèle à séries = étendue de ses générations. Séries sans génération retenue : écartées.
  const result: SnapshotModel[] = [];
  for (const model of models.values()) {
    const wasSeries = seriesIds.has(model.externalId.slice("wd:".length));
    if (wasSeries) {
      if (model.generations.length === 0) continue;
      model.yearStart = minOrNull(model.generations.flatMap((g) => (g.yearStart === null ? [] : [g.yearStart])));
      const ends = model.generations.map((g) => g.yearEnd);
      model.yearEnd = ends.includes(null) ? null : maxOrNull(ends as number[]);
    }
    model.generations.sort(compareByYearThenName);
    result.push(model);
  }
  return result.sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

function compareByYearThenName(a: { yearStart: number | null; name: string }, b: { yearStart: number | null; name: string }) {
  return (
    generationOrdinal(a.name) - generationOrdinal(b.name) ||
    (a.yearStart ?? Number.MAX_SAFE_INTEGER) - (b.yearStart ?? Number.MAX_SAFE_INTEGER) ||
    a.name.localeCompare(b.name, "fr")
  );
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"] as const;
const ROMAN_SUFFIX = new RegExp(`^(.*\\S)\\s+(${[...ROMAN].reverse().join("|")})$`);

/** « Clio IV » → { base: "Clio", ordinal: 4 } ; null si pas de numéro romain final. */
export function splitRomanSuffix(name: string): { base: string; ordinal: number } | null {
  const match = ROMAN_SUFFIX.exec(name.trim());
  if (!match?.[1] || !match[2]) return null;
  return { base: match[1], ordinal: ROMAN.indexOf(match[2] as (typeof ROMAN)[number]) + 1 };
}

/** Rang d'une génération d'après son numéro romain (« Clio IV » → 4) ; sans numéro : après les autres. */
function generationOrdinal(name: string): number {
  return splitRomanSuffix(name)?.ordinal ?? ROMAN.length + 1;
}

// ---------------------------------------------------------------------------
// ADEME Car Labelling
// ---------------------------------------------------------------------------

/** Lecteur CSV (guillemets, séparateur configurable). Renvoie des objets indexés par en-tête. */
export function parseCsv(text: string, delimiter: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const input = text.replace(/^﻿/, "");
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  const [header, ...body] = rows;
  if (!header) return [];
  return body
    .filter((cells) => cells.length === header.length)
    .map((cells) => Object.fromEntries(header.map((name, index) => [name, cells[index] ?? ""])));
}

/** « 96,000 » → 96 ; vide ou 0 → null. */
export function frenchNumber(value: string | undefined): number | null {
  if (!value) return null;
  const number = Number(value.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(number) && number > 0 ? Math.round(number) : null;
}

export interface AdemeVariantRow {
  brandName: string;
  modelName: string;
  variant: SnapshotVariant;
}

/** Convertit une ligne ADEME en version ; null si l'énergie n'est pas couverte (ex. GNV). */
export function ademeVariant(row: Record<string, string>, energyMap: Record<string, Energy>): AdemeVariantRow | null {
  const energy = energyMap[row["Energie"] ?? ""];
  const brandName = row["Marque"]?.trim();
  const modelName = row["Libellé modèle"]?.trim();
  const label = row["Description Commerciale"]?.trim();
  if (!energy || !brandName || !modelName || !label) return null;
  const displacementCc = frenchNumber(row["Cylindrée"]);
  const powerKw = frenchNumber(row["Puissance maximale"]) ?? frenchNumber(row["Puissance nominale électrique"]);
  const fingerprint = [brandName, modelName, label, energy, displacementCc, powerKw].join("|");
  return {
    brandName,
    modelName,
    variant: {
      externalId: `ademe:${createHash("sha256").update(fingerprint).digest("hex").slice(0, 20)}`,
      label: readableCase(label),
      energy,
      displacementCc,
      powerKw,
    },
  };
}

/**
 * Génération la plus récente d'un modèle (celle à laquelle on rattache les versions ADEME) :
 * parmi celles encore produites (fin inconnue), l'année de début connue la plus récente ;
 * à défaut, le numéro romain le plus élevé (« 208 II »). Les variantes sans numéro (« Clio V6 ») passent après.
 */
export function latestGeneration(model: SnapshotModel): SnapshotGeneration | null {
  const ordinal = (g: SnapshotGeneration) => splitRomanSuffix(g.name)?.ordinal ?? 0;
  const ranked = [...model.generations].sort(
    (a, b) =>
      Number(b.yearEnd === null) - Number(a.yearEnd === null) ||
      (b.yearStart ?? -1) - (a.yearStart ?? -1) ||
      ordinal(b) - ordinal(a),
  );
  return ranked[0] ?? null;
}

/**
 * Ajoute les versions ADEME d'une marque à ses modèles.
 * Rattachement : modèle de même nom normalisé → sa génération la plus récente (ou le modèle s'il n'en a pas).
 * Modèle absent de Wikidata : créé avec la source « ademe ».
 * Renvoie le nombre de modèles créés.
 */
export function mergeAdemeVariants(make: SnapshotMake, rows: readonly AdemeVariantRow[]): number {
  const byName = new Map(make.models.map((model) => [normalizeName(model.name), model]));
  let created = 0;
  for (const { modelName, variant } of rows) {
    const key = normalizeName(modelName);
    let model = byName.get(key);
    if (!model) {
      model = {
        externalId: `ademe:${make.key}/${key}`,
        source: "ademe",
        name: readableCase(modelName),
        yearStart: null,
        yearEnd: null,
        generations: [],
        variants: [],
      };
      byName.set(key, model);
      make.models.push(model);
      created++;
    }
    const target = latestGeneration(model)?.variants ?? model.variants;
    if (!target.some((existing) => existing.externalId === variant.externalId)) target.push(variant);
  }
  for (const model of make.models) {
    model.variants.sort(compareVariants);
    for (const generation of model.generations) generation.variants.sort(compareVariants);
  }
  make.models.sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return created;
}

function compareVariants(a: SnapshotVariant, b: SnapshotVariant) {
  return a.label.localeCompare(b.label, "fr") || a.externalId.localeCompare(b.externalId);
}

// ---------------------------------------------------------------------------
// Nettoyage et regroupement
// ---------------------------------------------------------------------------

export interface Curation {
  excludeNamePatterns: readonly string[];
  /** Noms exacts à exclure, par clé de marque. */
  excludeByBrand: Readonly<Record<string, readonly string[]>>;
}

/**
 * Retire le bruit : motifs exclus, exclusions de la marque, et modèles d'une autre marque connue
 * (« Dacia Logan » rattaché à Renault par son constructeur).
 */
export function applyCuration(
  models: readonly SnapshotModel[],
  brandKey: string,
  curation: Curation,
  otherBrandNames: readonly string[],
): SnapshotModel[] {
  const patterns = curation.excludeNamePatterns.map((pattern) => new RegExp(pattern, "iu"));
  const excludedNames = new Set((curation.excludeByBrand[brandKey] ?? []).map(normalizeName));
  const others = otherBrandNames.map(normalizeName).filter(Boolean);
  const keep = (name: string) =>
    !patterns.some((pattern) => pattern.test(name)) &&
    !excludedNames.has(normalizeName(name)) &&
    !others.some((other) => normalizeName(name).startsWith(other) && name.includes(" "));
  return models
    .filter((model) => keep(model.name))
    .map((model) => ({ ...model, generations: model.generations.filter((g) => keep(g.name)) }));
}

/**
 * Regroupe les modèles isolés nommés « X I », « X II »… comme générations du modèle « X »
 * (créé s'il n'existe pas). Ex. « 208 I » et « 208 II » → modèle « 208 ».
 */
export function groupRomanGenerations(models: readonly SnapshotModel[], brandKey: string): SnapshotModel[] {
  const result = models.map((model) => ({ ...model, generations: [...model.generations] }));
  const byName = new Map(result.map((model) => [normalizeName(model.name), model]));
  const absorbed = new Set<SnapshotModel>();
  for (const model of result) {
    if (model.generations.length > 0) continue;
    const split = splitRomanSuffix(model.name);
    if (!split) continue;
    const baseKey = normalizeName(split.base);
    let parent = byName.get(baseKey);
    if (parent === model) continue;
    if (!parent) {
      parent = {
        externalId: `group:${brandKey}/${baseKey}`,
        source: model.source,
        name: split.base,
        yearStart: null,
        yearEnd: null,
        generations: [],
        variants: [],
      };
      byName.set(baseKey, parent);
      result.push(parent);
    }
    parent.generations.push({
      externalId: model.externalId,
      name: model.name,
      yearStart: model.yearStart,
      yearEnd: model.yearEnd,
      variants: model.variants,
    });
    absorbed.add(model);
  }
  const out = result.filter((model) => !absorbed.has(model));
  for (const model of out) {
    model.generations.sort(compareByYearThenName);
    const starts = model.generations.flatMap((g) => (g.yearStart === null ? [] : [g.yearStart]));
    if (model.generations.length > 0 && starts.length > 0) model.yearStart = Math.min(...starts);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/**
 * Fusionne les modèles d'une marque portant le même nom normalisé (doublons Wikidata) :
 * on garde celui qui a des générations, et on réunit générations et versions.
 */
export function mergeDuplicateNames(models: readonly SnapshotModel[]): SnapshotModel[] {
  const byName = new Map<string, SnapshotModel>();
  const ordered = [...models].sort(
    (a, b) => b.generations.length - a.generations.length || a.externalId.localeCompare(b.externalId),
  );
  for (const model of ordered) {
    const key = normalizeName(model.name);
    const kept = byName.get(key);
    if (!kept) {
      byName.set(key, { ...model, generations: [...model.generations], variants: [...model.variants] });
      continue;
    }
    for (const generation of model.generations) {
      if (!kept.generations.some((g) => g.externalId === generation.externalId)) kept.generations.push(generation);
    }
    kept.variants.push(...model.variants.filter((v) => !kept.variants.some((k) => k.externalId === v.externalId)));
    kept.yearStart = [kept.yearStart, model.yearStart].filter((y) => y !== null).sort()[0] ?? null;
  }
  const result = [...byName.values()];
  for (const model of result) model.generations.sort(compareByYearThenName);
  return result.sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/**
 * Un même élément Wikidata peut apparaître deux fois :
 * - dans deux marques (modèles partagés, ex. Citroën C-Crosser / Peugeot 4007) : gardé dans la mieux classée ;
 * - comme génération d'un modèle et comme modèle à part (« Clio III » sous « Clio » et seul) : gardé comme génération.
 * Renvoie le nombre d'éléments retirés.
 */
export function dedupeAcrossMakes(makes: SnapshotMake[]): number {
  const ordered = [...makes].sort((a, b) => a.sortOrder - b.sortOrder);
  let removed = 0;
  const seenGenerations = new Set<string>();
  for (const make of ordered) {
    for (const model of make.models) {
      model.generations = model.generations.filter((generation) => {
        if (seenGenerations.has(generation.externalId)) {
          removed++;
          return false;
        }
        seenGenerations.add(generation.externalId);
        return true;
      });
    }
  }
  const seenModels = new Set<string>();
  for (const make of ordered) {
    make.models = make.models.filter((model) => {
      if (seenModels.has(model.externalId) || seenGenerations.has(model.externalId)) {
        removed++;
        return false;
      }
      seenModels.add(model.externalId);
      return true;
    });
  }
  return removed;
}
