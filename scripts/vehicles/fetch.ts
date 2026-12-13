/**
 * Récupère le référentiel véhicules depuis Wikidata (CC0) et ADEME Car Labelling (Licence Ouverte v2.0)
 * et écrit un instantané versionné : scripts/vehicles/snapshot.json.
 * Ne touche pas à la base : l'écriture en base est faite par `pnpm vehicles:import`.
 *
 * Usage : pnpm vehicles:fetch
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  ENERGIES,
  ademeVariant,
  applyCuration,
  buildWikidataModels,
  collectWikidataItems,
  dedupeAcrossMakes,
  groupRomanGenerations,
  mergeDuplicateNames,
  mergeAdemeVariants,
  parseCsv,
  type SnapshotMake,
  type SparqlBinding,
} from "./lib/transform";
import { brandsFileSchema, configSchema, curationSchema, type Snapshot, SNAPSHOT_FILE } from "./lib/files";

const DIR = import.meta.dirname;
const config = configSchema.parse(JSON.parse(readFileSync(path.join(DIR, "config.json"), "utf8")));
const { brands } = brandsFileSchema.parse(JSON.parse(readFileSync(path.join(DIR, "brands.json"), "utf8")));
const curation = curationSchema.parse(JSON.parse(readFileSync(path.join(DIR, "curation.json"), "utf8")));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchText(url: string, init?: RequestInit): Promise<string> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= config.wikidata.maxRetries; attempt++) {
    try {
      const response = await fetch(url, {
        ...init,
        headers: { "User-Agent": config.wikidata.userAgent, ...init?.headers },
      });
      if (response.ok) return await response.text();
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await sleep(config.wikidata.delayMs * attempt * attempt);
  }
  throw new Error(`Échec de ${url} : ${String(lastError)}`);
}

const sparqlResultSchema = z.object({
  results: z.object({ bindings: z.array(z.record(z.string(), z.object({ type: z.string(), value: z.string() }))) }),
});

async function sparql(query: string): Promise<SparqlBinding[]> {
  const body = new URLSearchParams({ query, format: "json" });
  const text = await fetchText(config.wikidata.sparqlEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/sparql-results+json" },
    body,
  });
  await sleep(config.wikidata.delayMs);
  return sparqlResultSchema.parse(JSON.parse(text)).results.bindings;
}

// Classes Wikidata : modèle automobile (Q3231690), série de modèles (Q59773381).
// Exclusions : concept-car (Q850270), voiture de course (Q673687).
const modelsQuery = (ids: readonly string[]) => `
SELECT ?m ?fr ?en ?series ?brandOf ?y1 ?y2 ?y3 ?y4 ?e1 ?e2 ?e3 ?excl WHERE {
  VALUES ?b { ${ids.map((id) => `wd:${id}`).join(" ")} }
  { ?m wdt:P1716 ?b } UNION { ?m wdt:P176 ?b }
  VALUES ?type { wd:Q3231690 wd:Q59773381 }
  ?m wdt:P31 ?type .
  OPTIONAL { ?m wdt:P1716 ?brandOf }
  OPTIONAL { ?m wdt:P179 ?series }
  OPTIONAL { ?m rdfs:label ?fr FILTER(LANG(?fr) = "fr") }
  OPTIONAL { ?m rdfs:label ?en FILTER(LANG(?en) = "en") }
  OPTIONAL { ?m wdt:P5204 ?y1 }
  OPTIONAL { ?m wdt:P2031 ?y2 }
  OPTIONAL { ?m wdt:P571 ?y3 }
  OPTIONAL { ?m p:P1071/pq:P580 ?y4 }
  OPTIONAL { ?m wdt:P2032 ?e1 }
  OPTIONAL { ?m wdt:P576 ?e2 }
  OPTIONAL { ?m p:P1071/pq:P582 ?e3 }
  OPTIONAL { VALUES ?excl { wd:Q850270 wd:Q673687 } ?m wdt:P31 ?excl }
}`;

const labelsQuery = (ids: readonly string[]) => `
SELECT ?m ?fr ?en WHERE {
  VALUES ?m { ${ids.map((id) => `wd:${id}`).join(" ")} }
  OPTIONAL { ?m rdfs:label ?fr FILTER(LANG(?fr) = "fr") }
  OPTIONAL { ?m rdfs:label ?en FILTER(LANG(?en) = "en") }
}`;

const ademeMetadataSchema = z.object({ dataUpdatedAt: z.string().optional() });

async function main() {
  const makes: SnapshotMake[] = [];
  for (const brand of brands) {
    const items = collectWikidataItems(await sparql(modelsQuery(brand.wikidataIds)));
    const missingSeries = [...new Set([...items.values()].flatMap((item) => [...item.series]))].filter(
      (id) => !items.has(id),
    );
    const seriesLabels = new Map<string, { labelFr: string | null; labelEn: string | null }>();
    if (missingSeries.length > 0) {
      for (const [id, item] of collectWikidataItems(await sparql(labelsQuery(missingSeries)))) {
        seriesLabels.set(id, { labelFr: item.labelFr, labelEn: item.labelEn });
      }
    }
    const otherBrandNames = brands.filter((other) => other.key !== brand.key).map((other) => other.name);
    const models = mergeDuplicateNames(
      groupRomanGenerations(
        applyCuration(buildWikidataModels(items, brand, seriesLabels, config.minYear), brand.key, curation, otherBrandNames),
        brand.key,
      ),
    );
    makes.push({ key: brand.key, name: brand.name, sortOrder: brand.rank, models });
    console.log(`Wikidata ${brand.name.padEnd(14)} ${String(models.length).padStart(4)} modèles`);
  }

  const shared = dedupeAcrossMakes(makes);
  if (shared > 0) console.log(`Wikidata : ${shared} éléments partagés entre marques, gardés dans la première marque`);

  const csv = await fetchText(config.ademe.csvUrl);
  const metadata = ademeMetadataSchema.parse(JSON.parse(await fetchText(config.ademe.metadataUrl)));
  const ademeRows = parseCsv(csv, ";")
    .map((row) => ademeVariant(row, config.ademe.energyMap))
    .filter((row) => row !== null);
  for (const make of makes) {
    const brand = brands.find((b) => b.key === make.key);
    const names = new Set(brand?.ademeNames ?? []);
    const rows = ademeRows.filter((row) => names.has(row.brandName));
    const created = mergeAdemeVariants(make, rows);
    if (rows.length > 0) console.log(`ADEME    ${make.name.padEnd(14)} ${String(rows.length).padStart(4)} versions, ${created} modèles ajoutés`);
  }

  const snapshot: Snapshot = {
    retrievedAt: new Date().toISOString(),
    minYear: config.minYear,
    energies: [...ENERGIES],
    sources: {
      wikidata: { ...config.wikidata.source, sourceUpdatedAt: null },
      ademe: { ...config.ademe.source, sourceUpdatedAt: metadata.dataUpdatedAt ?? null },
    },
    makes,
  };
  writeFileSync(SNAPSHOT_FILE, `${JSON.stringify(snapshot, null, 1)}\n`);
  const count = (f: (m: SnapshotMake) => number) => makes.reduce((sum, make) => sum + f(make), 0);
  console.log(
    `Instantané écrit : ${makes.length} marques, ${count((m) => m.models.length)} modèles, ` +
      `${count((m) => m.models.reduce((s, x) => s + x.generations.length, 0))} générations, ` +
      `${count((m) => m.models.reduce((s, x) => s + x.variants.length + x.generations.reduce((t, g) => t + g.variants.length, 0), 0))} versions.`,
  );
}

await main();
