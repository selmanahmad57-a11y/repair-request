/**
 * Réécrit dans scripts/catalog/catalog.json les pièces et symptômes créés ou modifiés dans l'administration
 * (admin_edited_at), pour que Git reste la sauvegarde du catalogue. Les entrées gérées par le fichier ne changent pas.
 * Entrée inactive : retirée du fichier. Le résultat est validé comme à l'import avant d'être écrit.
 * Par défaut, les entrées restent gérées par l'administration : un import ultérieur ne les modifie toujours pas.
 * Avec --release, l'export « rend la main » au fichier : admin_edited_at est effacé pour les entrées exportées
 * (sauf celles modifiées dans l'administration pendant l'export), et le prochain import les gère de nouveau.
 *
 * Usage : pnpm catalog:export [--release]   (puis relire le diff et commiter catalog.json)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { config as loadEnv } from "dotenv";
import { and, eq, isNotNull } from "drizzle-orm";

loadEnv({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/lib/db/client");
const { repairItems, repairSystems, symptoms } = await import("@/lib/db/schema");
const { getEntry } = await import("@/lib/catalog/admin-repository");
const { CATALOG_FILE, resolveCatalog } = await import("./lib/data");
const { mergeAdminEntries } = await import("./lib/export");
const { readSeedData } = await import("@/scripts/seed/data");
type AdminCatalogEntry = import("./lib/export").AdminCatalogEntry;
type CatalogFile = import("./lib/export").CatalogFile;

const release = process.argv.includes("--release");
const db = getDb();
const [systemRows, itemRows, adminItems, adminSymptoms] = await Promise.all([
  db.select({ id: repairSystems.id, key: repairSystems.key }).from(repairSystems),
  db.select({ id: repairItems.id, key: repairItems.key }).from(repairItems),
  db.select({ id: repairItems.id, editedAt: repairItems.adminEditedAt }).from(repairItems).where(isNotNull(repairItems.adminEditedAt)),
  db.select({ id: symptoms.id, editedAt: symptoms.adminEditedAt }).from(symptoms).where(isNotNull(symptoms.adminEditedAt)),
]);
const systemKey = new Map(systemRows.map((row) => [row.id, row.key]));
const itemKey = new Map(itemRows.map((row) => [row.id, row.key]));

const entries: AdminCatalogEntry[] = [];
for (const [type, rows] of [
  ["item", adminItems],
  ["symptom", adminSymptoms],
] as const) {
  for (const { id } of rows) {
    const entry = await getEntry(type, id);
    if (!entry) continue;
    entries.push({
      type,
      key: entry.key,
      system: systemKey.get(entry.systemId)!,
      active: entry.active,
      labels: entry.labels,
      synonyms: entry.synonyms,
      energies: entry.energies,
      items: entry.items.map((itemId) => itemKey.get(itemId)!),
      urgent: entry.urgent,
    });
  }
}

const current = JSON.parse(readFileSync(CATALOG_FILE, "utf8")) as CatalogFile;
const { file, report } = mergeAdminEntries(current, entries);
// Même validation que l'import : un fichier invalide n'est jamais écrit.
resolveCatalog(file, readSeedData().languages.map((language) => language.code));

const changes = report.added.length + report.updated.length + report.removed.length + report.droppedLinks.length;
if (changes === 0) {
  console.log(`catalog.json déjà à jour (${entries.length} entrée(s) gérée(s) dans l'administration).`);
} else {
  writeFileSync(CATALOG_FILE, `${JSON.stringify(file, null, 2)}\n`);
  const line = (label: string, keys: string[]) => (keys.length ? `\n- ${label} : ${keys.join(", ")}` : "");
  console.log(
    `catalog.json mis à jour (v${file.version}).` +
      line("ajoutées", report.added) +
      line("modifiées", report.updated) +
      line("retirées (inactives)", report.removed) +
      line("liens retirés (pièce inactive)", report.droppedLinks),
  );
}

if (release && entries.length > 0) {
  // Une entrée modifiée pendant l'export (date différente) reste gérée par l'administration.
  const released = await Promise.all([
    ...adminItems.map(({ id, editedAt }) =>
      db
        .update(repairItems)
        .set({ adminEditedAt: null })
        .where(and(eq(repairItems.id, id), eq(repairItems.adminEditedAt, editedAt!)))
        .returning({ key: repairItems.key }),
    ),
    ...adminSymptoms.map(({ id, editedAt }) =>
      db
        .update(symptoms)
        .set({ adminEditedAt: null })
        .where(and(eq(symptoms.id, id), eq(symptoms.adminEditedAt, editedAt!)))
        .returning({ key: symptoms.key }),
    ),
  ]);
  const keys = released.flat().map((row) => row.key);
  console.log(
    `Main rendue au fichier pour ${keys.length} entrée(s) : ${keys.join(", ")}.\n` +
      "Commitez catalog.json avant le prochain pnpm catalog:import : l'import gère de nouveau ces entrées.",
  );
}
