/**
 * Contrôle CI de la base :
 * 1. `drizzle-kit check` : cohérence des fichiers de migration entre eux ;
 * 2. le schéma Drizzle ne contient aucun changement sans migration commitée :
 *    on génère dans une copie temporaire du dossier /drizzle et on exige « No schema changes ».
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./lib/locales";

function drizzleKit(args: string[]): string {
  try {
    return execFileSync("pnpm", ["exec", "drizzle-kit", ...args], { cwd: ROOT, encoding: "utf8", stdio: "pipe" });
  } catch (error) {
    const { stdout = "", stderr = "" } = error as { stdout?: string; stderr?: string };
    console.error(stdout, stderr);
    process.exit(1);
  }
}

function fail(message: string, output: string): never {
  console.error(output);
  console.error(`db:check — ${message}`);
  process.exit(1);
}

const checkOutput = drizzleKit(["check"]);
if (!/Everything's fine/i.test(checkOutput)) fail("migrations incohérentes (drizzle-kit check).", checkOutput);

// Chemin RELATIF : drizzle-kit ne gère pas correctement les chemins absolus pour --out.
const tempOut = path.join("node_modules", ".cache", "db-check");
rmSync(path.join(ROOT, tempOut), { recursive: true, force: true });
mkdirSync(path.join(ROOT, tempOut), { recursive: true });
try {
  cpSync(path.join(ROOT, "drizzle"), path.join(ROOT, tempOut), { recursive: true });
  const output = drizzleKit(["generate", "--dialect=postgresql", "--schema=./lib/db/schema/index.ts", `--out=./${tempOut}`]);
  if (!/No schema changes/i.test(output)) {
    fail("le schéma Drizzle a changé sans migration : lancer `pnpm db:generate` et commiter.", output);
  }
  console.log("db:check — OK (schéma et migrations cohérents)");
} finally {
  rmSync(path.join(ROOT, tempOut), { recursive: true, force: true });
}
