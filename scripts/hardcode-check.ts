/**
 * Contrôle CI : aucune valeur métier en dur (montants, taux, délais, URL, monnaies)
 * dans le code applicatif. Ces valeurs vont dans /lib/config, en base ou en variables d'environnement.
 * Exception justifiée : `// hardcode-ok: raison` sur la ligne (ou la ligne précédente).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { findHardcodedValues } from "./lib/hardcode";
import { ROOT } from "./lib/locales";

const SCANNED = ["app", "components", "lib", "i18n", "proxy.ts", "instrumentation.ts"];
// Schéma de base : longueurs de colonnes (techniques). Fichiers générés : hors contrôle.
const EXCLUDED = [path.join("lib", "db", "schema"), ".generated.ts", ".d.ts"];

function collect(target: string): string[] {
  const full = path.join(ROOT, target);
  if (EXCLUDED.some((excluded) => target.includes(excluded))) return [];
  let stats;
  try {
    stats = statSync(full);
  } catch {
    return [];
  }
  if (stats.isDirectory()) return readdirSync(full).flatMap((entry) => collect(path.join(target, entry)));
  return /\.tsx?$/.test(target) ? [target] : [];
}

const files = SCANNED.flatMap(collect);
const findings = files.flatMap((file) => findHardcodedValues(file, readFileSync(path.join(ROOT, file), "utf8")));

if (findings.length > 0) {
  console.error(`hardcode:check — ${findings.length} valeur(s) en dur :`);
  for (const f of findings) console.error(`  • ${f.file}:${f.line} [${f.kind}] ${f.text}`);
  console.error("Déplacer la valeur dans /lib/config (base) ou en variable d'environnement.");
  process.exit(1);
}
console.log(`hardcode:check — OK (${files.length} fichiers)`);
