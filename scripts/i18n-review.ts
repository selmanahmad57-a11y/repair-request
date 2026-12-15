/**
 * Relecture des traductions par des locuteurs natifs (S19).
 *
 * Export : un fichier CSV par langue (interface et catalogue), à ouvrir dans un tableur ; le relecteur remplit
 * « correction proposée » (et « commentaire ») sans toucher aux autres colonnes.
 *   pnpm i18n:review export [dossier] [langues…]      (défaut : translation-review/, pt ar)
 *
 * Import : applique les corrections proposées aux fichiers /messages/<langue>.json et à catalog.json, après
 * contrôle (clé connue, mêmes variables {…} que le français, accolades équilibrées). Rien n'est écrit s'il y a une
 * erreur. Ensuite : relire le diff, `pnpm check`, puis `pnpm catalog:import` pour charger le catalogue en base.
 *   pnpm i18n:review import <fichier.csv> <langue>
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import {
  balanced,
  flatten,
  placeholders,
  readReviewCsv,
  setMessage,
  SYNONYM_SEPARATOR,
  toCsv,
  type Messages,
  type ReviewRow,
} from "./i18n-review/lib";

const ROOT = path.join(import.meta.dirname, "..");
const SOURCE_LANGUAGE = "fr";
const messagesPath = (language: string) => path.join(ROOT, "messages", `${language}.json`);
const CATALOG_PATH = path.join(ROOT, "scripts", "catalog", "catalog.json");

type Labels = Record<string, string>;
interface CatalogEntry {
  key: string;
  labels: Labels;
  synonyms?: Record<string, string[]>;
}
type Catalog = { version: number } & Record<"systems" | "items" | "symptoms", CatalogEntry[]>;
const CATALOG_LISTS = ["systems", "items", "symptoms"] as const;

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;
const writeJson = (file: string, value: unknown) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

function exportRows(language: string): ReviewRow[] {
  const french = flatten(readJson<Messages>(messagesPath(SOURCE_LANGUAGE)));
  const target = flatten(readJson<Messages>(messagesPath(language)));
  const rows: ReviewRow[] = [...french].map(([key, text]) => ({
    source: "interface",
    key,
    french: text,
    current: target.get(key) ?? "",
    proposed: "",
    comment: "",
  }));
  const catalog = readJson<Catalog>(CATALOG_PATH);
  for (const list of CATALOG_LISTS) {
    for (const entry of catalog[list]) {
      rows.push({ source: "catalogue", key: `${list}.${entry.key}.label`, french: entry.labels[SOURCE_LANGUAGE] ?? "", current: entry.labels[language] ?? "", proposed: "", comment: "" });
      if (list !== "systems") {
        rows.push({
          source: "catalogue",
          key: `${list}.${entry.key}.synonyms`,
          french: (entry.synonyms?.[SOURCE_LANGUAGE] ?? []).join(SYNONYM_SEPARATOR),
          current: (entry.synonyms?.[language] ?? []).join(SYNONYM_SEPARATOR),
          proposed: "",
          comment: "",
        });
      }
    }
  }
  return rows;
}

function importRows(rows: readonly ReviewRow[], language: string): void {
  const messages = readJson<Messages>(messagesPath(language));
  const french = flatten(readJson<Messages>(messagesPath(SOURCE_LANGUAGE)));
  const catalog = readJson<Catalog>(CATALOG_PATH);
  const errors: string[] = [];
  let interfaceChanges = 0;
  let catalogChanges = 0;

  for (const row of rows) {
    const proposed = row.proposed.trim();
    if (!proposed || proposed === row.current.trim()) continue;
    if (row.source === "interface") {
      const source = french.get(row.key);
      if (source === undefined) errors.push(`${row.key} : clé inconnue`);
      else if (!balanced(proposed)) errors.push(`${row.key} : accolades non équilibrées`);
      else if (placeholders(proposed).join(",") !== placeholders(source).join(",")) {
        errors.push(`${row.key} : variables ${placeholders(proposed).join(", ") || "aucune"} au lieu de ${placeholders(source).join(", ") || "aucune"}`);
      } else if (setMessage(messages, row.key, proposed)) interfaceChanges++;
      else errors.push(`${row.key} : clé absente de messages/${language}.json`);
      continue;
    }
    const [list, key, field] = row.key.split(".");
    const entry = CATALOG_LISTS.includes(list as never) ? catalog[list as (typeof CATALOG_LISTS)[number]].find((e) => e.key === key) : undefined;
    if (!entry || (field !== "label" && field !== "synonyms")) {
      errors.push(`${row.key} : entrée du catalogue inconnue`);
      continue;
    }
    if (field === "label") entry.labels[language] = proposed;
    else {
      entry.synonyms = { ...entry.synonyms, [language]: proposed.split(/\s*;\s*/).filter(Boolean) };
    }
    catalogChanges++;
  }

  if (errors.length > 0) {
    console.error(`Aucune modification écrite — ${errors.length} erreur(s) :\n${errors.map((e) => `  • ${e}`).join("\n")}`);
    process.exit(1);
  }
  if (interfaceChanges > 0) writeJson(messagesPath(language), messages);
  if (catalogChanges > 0) {
    catalog.version += 1;
    writeJson(CATALOG_PATH, catalog);
  }
  console.log(`${interfaceChanges} texte(s) d'interface et ${catalogChanges} texte(s) du catalogue corrigés (${language}).`);
  if (catalogChanges > 0) console.log(`catalog.json passe en version ${catalog.version} : lancer pnpm catalog:import.`);
}

const [command, ...args] = process.argv.slice(2);
if (command === "export") {
  const [directory = "translation-review", ...languages] = args;
  mkdirSync(directory, { recursive: true });
  for (const language of languages.length > 0 ? languages : ["pt", "ar"]) {
    const file = path.join(directory, `relecture-${language}.csv`);
    const rows = exportRows(language);
    writeFileSync(file, toCsv(rows));
    console.log(`${file} : ${rows.length} lignes`);
  }
} else if (command === "import" && args.length === 2) {
  const [file, language] = args as [string, string];
  importRows(readReviewCsv(readFileSync(file, "utf8")), language);
} else {
  console.error("Usage : pnpm i18n:review export [dossier] [langues…] | pnpm i18n:review import <fichier.csv> <langue>");
  process.exit(1);
}
