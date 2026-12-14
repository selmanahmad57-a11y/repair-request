import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Prompt } from "./types";

/**
 * Prompts versionnés (cahier des charges §8) : un fichier par version, /prompts/<nom>/v<version>.md.
 * Une modification de prompt = un nouveau fichier de version (l'ancien est conservé), puis le jeu de test qualité.
 */
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VERSION_FILE = /^v([1-9]\d*)\.md$/;

export class PromptNotFoundError extends Error {
  constructor(name: string, version?: number) {
    super(`prompt introuvable : ${name}${version === undefined ? "" : ` (version ${version})`}`);
    this.name = "PromptNotFoundError";
  }
}

/** Charge un prompt par nom et version ; sans version, la plus récente. */
export async function loadPrompt(name: string, version?: number, baseDir = path.join(process.cwd(), "prompts")): Promise<Prompt> {
  if (!NAME.test(name)) throw new PromptNotFoundError(name, version);
  const dir = path.join(baseDir, name);
  const versions = (await readdir(dir).catch(() => [] as string[]))
    .map((file) => VERSION_FILE.exec(file)?.[1])
    .filter((v): v is string => v !== undefined)
    .map(Number);
  const chosen = version ?? (versions.length ? Math.max(...versions) : undefined);
  if (chosen === undefined || !versions.includes(chosen)) throw new PromptNotFoundError(name, version);
  const text = await readFile(path.join(dir, `v${chosen}.md`), "utf8");
  return { name, version: chosen, text: text.trim() };
}

/** Remplace les variables {{nom}} du prompt ; une variable manquante ou en trop est une erreur. */
export function renderPrompt(prompt: Prompt, variables: Record<string, string>): Prompt {
  const used = new Set<string>();
  const text = prompt.text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const value = variables[key];
    if (value === undefined) throw new Error(`variable manquante dans le prompt ${prompt.name} v${prompt.version} : ${key}`);
    used.add(key);
    return value;
  });
  const unused = Object.keys(variables).filter((key) => !used.has(key));
  if (unused.length) throw new Error(`variables inutilisées dans le prompt ${prompt.name} v${prompt.version} : ${unused.join(", ")}`);
  return { ...prompt, text };
}
