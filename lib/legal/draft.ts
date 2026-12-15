import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Projet de conditions d'utilisation (docs/juriste/conditions-utilisation-projet.md) affiché tel quel sur la page
 * /<langue>/terms tant qu'il n'est pas validé : une seule source, celle que relit le juriste. Le texte validé
 * deviendra des traductions de l'interface (4 langues).
 *
 * Markdown restreint au besoin du document : titres ##/###, paragraphes, listes « - », gras **…**, code `…`.
 * Le titre # et la note d'introduction (bloc « > », destinée au juriste) ne sont pas affichés : la page a son titre
 * et son bandeau « projet ». Aucun HTML n'est interprété.
 */
export const TERMS_DRAFT_PATH = path.join(process.cwd(), "docs", "juriste", "conditions-utilisation-projet.md");

export type Inline = { kind: "text" | "strong" | "code"; text: string };
export type Block =
  | { kind: "h2"; text: string }
  | { kind: "h3"; text: string }
  | { kind: "p"; inlines: Inline[] }
  | { kind: "ul"; items: Inline[][] };

/** « a **b** `c` » → morceaux de texte, gras et code. */
export function parseInline(text: string): Inline[] {
  const parts: Inline[] = [];
  const pattern = /\*\*(?<strong>.+?)\*\*|`(?<code>[^`]+)`/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push({ kind: "text", text: text.slice(last, match.index) });
    const { strong, code } = match.groups ?? {};
    parts.push(strong !== undefined ? { kind: "strong", text: strong } : { kind: "code", text: code ?? "" });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts;
}

export function parseDraft(markdown: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: "p", inlines: parseInline(paragraph.join(" ")) });
    if (list.length > 0) blocks.push({ kind: "ul", items: list.map(parseInline) });
    paragraph = [];
    list = [];
  };
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("> ") || line === ">" || /^# /.test(line)) {
      flush();
    } else if (line.startsWith("### ")) {
      flush();
      blocks.push({ kind: "h3", text: line.replace(/^###\s+/, "") });
    } else if (line.startsWith("## ")) {
      flush();
      blocks.push({ kind: "h2", text: line.replace(/^##\s+/, "") });
    } else if (line.startsWith("- ")) {
      if (paragraph.length > 0) flush();
      list.push(line.replace(/^-\s+/, ""));
    } else {
      if (list.length > 0) flush();
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}

export function loadTermsDraft(): Block[] {
  return parseDraft(readFileSync(TERMS_DRAFT_PATH, "utf8"));
}
