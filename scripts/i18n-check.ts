/**
 * Contrôle CI des traductions :
 * 1. toutes les clés présentes, non vides, mêmes arguments ICU dans toutes les langues ;
 * 2. i18n/locales.generated.ts à jour avec /messages ;
 * 3. chaque langue du seed (table languages) a son fichier de traduction, et inversement.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { compareMessages } from "./lib/i18n";
import { GENERATED_LOCALES_FILE, listMessageLocales, MESSAGES_DIR, renderLocalesModule } from "./lib/locales";
import { readSeedData } from "./seed/data";

const errors: string[] = [];
const locales = listMessageLocales();

const messages = Object.fromEntries(
  locales.map((locale) => [locale, JSON.parse(readFileSync(path.join(MESSAGES_DIR, `${locale}.json`), "utf8"))]),
);
for (const issue of compareMessages(messages)) {
  errors.push(`[${issue.locale}] ${issue.key} : ${issue.problem}${issue.detail ? ` (${issue.detail})` : ""}`);
}

if (readFileSync(GENERATED_LOCALES_FILE, "utf8") !== renderLocalesModule(locales)) {
  errors.push("i18n/locales.generated.ts n'est pas à jour : lancer `pnpm i18n:generate`.");
}

const seedLanguages = readSeedData().languages.map((language) => language.code).sort();
for (const code of seedLanguages) {
  if (!locales.includes(code)) errors.push(`Langue « ${code} » déclarée dans le seed sans fichier messages/${code}.json.`);
}
for (const code of locales) {
  if (!seedLanguages.includes(code)) errors.push(`Fichier messages/${code}.json sans langue « ${code} » dans le seed.`);
}

if (errors.length > 0) {
  console.error(`i18n:check — ${errors.length} problème(s) :\n${errors.map((e) => `  • ${e}`).join("\n")}`);
  process.exit(1);
}
console.log(`i18n:check — OK (${locales.join(", ")})`);
