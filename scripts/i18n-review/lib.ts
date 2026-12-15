/**
 * Relecture des traductions par des locuteurs natifs (S19) : fonctions pures de l'export CSV et du réimport.
 * Une ligne par texte : interface (fichiers /messages) ou catalogue (libellés et synonymes de catalog.json).
 */

export type Messages = { [key: string]: string | Messages };
export type Source = "interface" | "catalogue";

export interface ReviewRow {
  source: Source;
  key: string;
  french: string;
  current: string;
  proposed: string;
  comment: string;
}

export const HEADER = ["source", "clé", "français", "traduction actuelle", "correction proposée", "commentaire"] as const;
/** Séparateur des synonymes dans une cellule. */
export const SYNONYM_SEPARATOR = " ; ";

/** Messages imbriqués → clés « A.b.c ». */
export function flatten(messages: Messages, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(path, value);
    else for (const [nested, text] of flatten(value, path)) out.set(nested, text);
  }
  return out;
}

/** Remplace la valeur d'une clé « A.b.c » existante ; faux si la clé n'existe pas. */
export function setMessage(messages: Messages, path: string, value: string): boolean {
  const parts = path.split(".");
  let node: Messages = messages;
  for (const part of parts.slice(0, -1)) {
    const next = node[part];
    if (typeof next !== "object") return false;
    node = next;
  }
  const last = parts[parts.length - 1]!;
  if (typeof node[last] !== "string") return false;
  node[last] = value;
  return true;
}

/** Noms des variables ICU de premier niveau ({name}, {count, plural, …}) : une traduction doit garder les mêmes. */
export function placeholders(text: string): string[] {
  const names = new Set<string>();
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "{") {
      if (depth === 0) {
        const match = /^\{\s*([A-Za-z_][\w]*)/.exec(text.slice(i));
        if (match) names.add(match[1]!);
      }
      depth++;
    } else if (char === "}") depth = Math.max(0, depth - 1);
  }
  return [...names].sort();
}

/** Accolades équilibrées (sinon le message ICU ne se compile pas). */
export function balanced(text: string): boolean {
  let depth = 0;
  for (const char of text) {
    if (char === "{") depth++;
    if (char === "}" && --depth < 0) return false;
  }
  return depth === 0;
}

const quote = (cell: string) => (/[",\r\n;]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);

/** CSV (RFC 4180, séparateur virgule) avec BOM UTF-8 et fins de ligne CRLF : s'ouvre tel quel dans un tableur. */
export function toCsv(rows: readonly ReviewRow[]): string {
  const lines = [HEADER.join(","), ...rows.map((r) => [r.source, r.key, r.french, r.current, r.proposed, r.comment].map(quote).join(","))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** Lecture d'un CSV RFC 4180 (guillemets, retours à la ligne dans une cellule, BOM). Séparateur virgule ou point-virgule. */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^﻿/, "");
  const firstLine = input.slice(0, input.search(/\r?\n|$/));
  const separator = firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === separator) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Lignes de relecture lues dans un CSV exporté (en-tête vérifié). */
export function readReviewCsv(text: string): ReviewRow[] {
  const [header, ...rows] = parseCsv(text);
  if (!header || header.map((h) => h.trim()).join("|") !== HEADER.join("|")) {
    throw new Error(`En-tête inattendu : ${header?.join(", ")} (attendu : ${HEADER.join(", ")})`);
  }
  return rows.map(([source = "", key = "", french = "", current = "", proposed = "", comment = ""]) => {
    if (source !== "interface" && source !== "catalogue") throw new Error(`Source inconnue : ${source} (${key})`);
    return { source, key, french, current, proposed, comment };
  });
}
