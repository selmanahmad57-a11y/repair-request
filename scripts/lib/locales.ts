import { readdirSync } from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "..", "..");
export const MESSAGES_DIR = path.join(ROOT, "messages");
export const GENERATED_LOCALES_FILE = path.join(ROOT, "i18n", "locales.generated.ts");

/** Codes de langue déduits des fichiers /messages/<code>.json, triés. */
export function listMessageLocales(dir = MESSAGES_DIR): string[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.slice(0, -".json".length))
    .sort();
}

export function renderLocalesModule(locales: readonly string[]): string {
  return [
    "// Fichier généré par `pnpm i18n:generate` à partir de /messages — ne pas modifier à la main.",
    `export const locales = ${JSON.stringify(locales)} as const;`,
    "",
    "export type Locale = (typeof locales)[number];",
    "",
  ].join("\n");
}
