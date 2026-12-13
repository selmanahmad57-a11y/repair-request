/**
 * Charge l'instantané scripts/vehicles/snapshot.json dans la base (Neon).
 * Idempotent : upsert par clé externe ; les lignes absentes de l'instantané sont désactivées (jamais supprimées,
 * des demandes peuvent y faire référence).
 *
 * Usage : pnpm vehicles:import
 */
import { readFileSync } from "node:fs";
import { config as loadEnv } from "dotenv";
import { and, eq, inArray, notInArray, sql, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/lib/db/client");
const { dataSources, vehicleGenerations, vehicleMakes, vehicleModels, vehicleSearchEntries, vehicleVariants } =
  await import("@/lib/db/schema");
const { vehicleSearchText } = await import("@/lib/vehicles/search-text");
const { snapshotSchema, SNAPSHOT_FILE } = await import("./lib/files");

const snapshot = snapshotSchema.parse(JSON.parse(readFileSync(SNAPSHOT_FILE, "utf8")));
assertUniqueExternalIds();

/** Une même clé externe deux fois ferait échouer l'upsert : on vérifie avant d'écrire. */
function assertUniqueExternalIds() {
  const seen = new Map<string, number>();
  const add = (kind: string, id: string) => seen.set(`${kind}:${id}`, (seen.get(`${kind}:${id}`) ?? 0) + 1);
  for (const make of snapshot.makes) {
    for (const model of make.models) {
      add("model", model.externalId);
      for (const variant of model.variants) add("variant", variant.externalId);
      for (const generation of model.generations) {
        add("generation", generation.externalId);
        for (const variant of generation.variants) add("variant", variant.externalId);
      }
    }
  }
  const duplicates = [...seen].filter(([, count]) => count > 1).map(([key]) => key);
  if (duplicates.length > 0) throw new Error(`Clés externes en double dans l'instantané : ${duplicates.slice(0, 10).join(", ")}`);
}
const db = getDb();
const CHUNK = 500;

function chunks<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

/** Pour un upsert : « colonne = excluded.colonne » pour chaque colonne donnée. */
function excluded(columns: Record<string, PgColumn>): Record<string, SQL> {
  return Object.fromEntries(Object.entries(columns).map(([key, column]) => [key, sql.raw(`excluded."${column.name}"`)]));
}

async function deactivateMissing(table: PgTable & { externalId: PgColumn; active: PgColumn }, keep: string[]) {
  if (keep.length === 0) return;
  await db.update(table).set({ active: false }).where(and(eq(table.active, true), notInArray(table.externalId, keep)));
}

// 1. Sources (mention obligatoire de la licence et de la date)
const retrievedAt = new Date(snapshot.retrievedAt);
for (const [key, source] of Object.entries(snapshot.sources)) {
  const values = {
    key,
    name: source.name,
    license: source.license,
    licenseUrl: source.licenseUrl,
    url: source.url,
    sourceUpdatedAt: source.sourceUpdatedAt ? new Date(source.sourceUpdatedAt) : null,
    retrievedAt,
  };
  await db.insert(dataSources).values(values).onConflictDoUpdate({ target: dataSources.key, set: values });
}

// 2. Marques
const makeRows = snapshot.makes.map((make) => ({ key: make.key, name: make.name, sortOrder: make.sortOrder, active: true }));
await db
  .insert(vehicleMakes)
  .values(makeRows)
  .onConflictDoUpdate({
    target: vehicleMakes.key,
    set: excluded({ name: vehicleMakes.name, sortOrder: vehicleMakes.sortOrder, active: vehicleMakes.active }),
  });
await db
  .update(vehicleMakes)
  .set({ active: false })
  .where(notInArray(vehicleMakes.key, makeRows.map((m) => m.key)));
const makeIds = new Map(
  (await db.select({ id: vehicleMakes.id, key: vehicleMakes.key }).from(vehicleMakes)).map((m) => [m.key, m.id]),
);

// 3. Modèles
const modelRows = snapshot.makes.flatMap((make) =>
  make.models.map((model) => ({
    makeId: makeIds.get(make.key)!,
    externalId: model.externalId,
    source: model.source,
    name: model.name,
    yearStart: model.yearStart,
    yearEnd: model.yearEnd,
    active: true,
  })),
);
const modelUpdate = excluded({
  makeId: vehicleModels.makeId,
  source: vehicleModels.source,
  name: vehicleModels.name,
  yearStart: vehicleModels.yearStart,
  yearEnd: vehicleModels.yearEnd,
  active: vehicleModels.active,
});
for (const part of chunks(modelRows)) {
  await db.insert(vehicleModels).values(part).onConflictDoUpdate({ target: vehicleModels.externalId, set: modelUpdate });
}
const modelIds = new Map<string, number>();
for (const part of chunks(modelRows.map((m) => m.externalId))) {
  const rows = await db
    .select({ id: vehicleModels.id, externalId: vehicleModels.externalId })
    .from(vehicleModels)
    .where(inArray(vehicleModels.externalId, part));
  for (const row of rows) modelIds.set(row.externalId, row.id);
}

// 4. Générations
const generationRows = snapshot.makes.flatMap((make) =>
  make.models.flatMap((model) =>
    model.generations.map((generation, index) => ({
      modelId: modelIds.get(model.externalId)!,
      externalId: generation.externalId,
      source: model.source,
      name: generation.name,
      yearStart: generation.yearStart,
      yearEnd: generation.yearEnd,
      sortOrder: index,
      active: true,
    })),
  ),
);
const generationUpdate = excluded({
  modelId: vehicleGenerations.modelId,
  source: vehicleGenerations.source,
  name: vehicleGenerations.name,
  yearStart: vehicleGenerations.yearStart,
  yearEnd: vehicleGenerations.yearEnd,
  sortOrder: vehicleGenerations.sortOrder,
  active: vehicleGenerations.active,
});
for (const part of chunks(generationRows)) {
  await db
    .insert(vehicleGenerations)
    .values(part)
    .onConflictDoUpdate({ target: vehicleGenerations.externalId, set: generationUpdate });
}
const generationIds = new Map<string, number>();
for (const part of chunks(generationRows.map((g) => g.externalId))) {
  const rows = await db
    .select({ id: vehicleGenerations.id, externalId: vehicleGenerations.externalId })
    .from(vehicleGenerations)
    .where(inArray(vehicleGenerations.externalId, part));
  for (const row of rows) generationIds.set(row.externalId, row.id);
}

// 5. Versions (ADEME)
const variantRows = snapshot.makes.flatMap((make) =>
  make.models.flatMap((model) => {
    const modelId = modelIds.get(model.externalId)!;
    const toRow = (generationId: number | null) => (variant: (typeof model.variants)[number]) => ({
      modelId,
      generationId,
      externalId: variant.externalId,
      source: "ademe" as const,
      label: variant.label,
      energy: variant.energy,
      displacementCc: variant.displacementCc,
      powerKw: variant.powerKw,
      active: true,
    });
    return [
      ...model.variants.map(toRow(null)),
      ...model.generations.flatMap((g) => g.variants.map(toRow(generationIds.get(g.externalId)!))),
    ];
  }),
);
const variantUpdate = excluded({
  modelId: vehicleVariants.modelId,
  generationId: vehicleVariants.generationId,
  label: vehicleVariants.label,
  energy: vehicleVariants.energy,
  displacementCc: vehicleVariants.displacementCc,
  powerKw: vehicleVariants.powerKw,
  active: vehicleVariants.active,
});
for (const part of chunks(variantRows)) {
  await db.insert(vehicleVariants).values(part).onConflictDoUpdate({ target: vehicleVariants.externalId, set: variantUpdate });
}

// 6. Désactivation de ce qui a disparu de l'instantané
await deactivateMissing(vehicleVariants, variantRows.map((v) => v.externalId));
await deactivateMissing(vehicleGenerations, generationRows.map((g) => g.externalId));
await deactivateMissing(vehicleModels, modelRows.map((m) => m.externalId));

// 7. Index de recherche (F1) : une entrée par modèle et par génération actifs, texte normalisé.
//    Reconstruit entièrement, en une seule transaction (db.batch) : la recherche n'est jamais vide pendant l'import.
const makeNames = new Map(snapshot.makes.map((make) => [make.key, make.name]));
const searchRows = snapshot.makes.flatMap((make) =>
  make.models.flatMap((model) => {
    const base = { makeId: makeIds.get(make.key)!, modelId: modelIds.get(model.externalId)! };
    const makeName = makeNames.get(make.key)!;
    return [
      { ...base, generationId: null, searchText: vehicleSearchText(makeName, model.name, null) },
      ...model.generations.map((generation) => ({
        ...base,
        generationId: generationIds.get(generation.externalId)!,
        searchText: vehicleSearchText(makeName, model.name, generation.name),
      })),
    ];
  }),
);
const searchInserts = chunks(searchRows).map((part) => db.insert(vehicleSearchEntries).values(part));
await db.batch([db.delete(vehicleSearchEntries), ...searchInserts]);

console.log(
  `Import OK : ${makeRows.length} marques, ${modelRows.length} modèles, ${generationRows.length} générations, ${variantRows.length} versions, ${searchRows.length} entrées de recherche.`,
);
