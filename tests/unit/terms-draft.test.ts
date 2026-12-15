import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseDraft, parseInline, TERMS_DRAFT_PATH } from "@/lib/legal/draft";

describe("projet de conditions d'utilisation (page /terms)", () => {
  it("gras et code, sans interpréter de HTML", () => {
    expect(parseInline("a **b** `c` <script>")).toEqual([
      { kind: "text", text: "a " },
      { kind: "strong", text: "b" },
      { kind: "text", text: " " },
      { kind: "code", text: "c" },
      { kind: "text", text: " <script>" },
    ]);
  });

  it("titres, paragraphes sur plusieurs lignes, listes ; titre # et note « > » au juriste omis", () => {
    const blocks = parseDraft("# Titre\n\n> note\n> suite\n\n## Partie\n\n### A1\n\nligne 1\nligne 2\n\n- un\n- deux\n");
    expect(blocks).toEqual([
      { kind: "h2", text: "Partie" },
      { kind: "h3", text: "A1" },
      { kind: "p", inlines: [{ kind: "text", text: "ligne 1 ligne 2" }] },
      { kind: "ul", items: [[{ kind: "text", text: "un" }], [{ kind: "text", text: "deux" }]] },
    ]);
  });

  it("le document du juriste se lit : parties et articles présents", () => {
    const blocks = parseDraft(readFileSync(TERMS_DRAFT_PATH, "utf8"));
    expect(blocks.filter((b) => b.kind === "h2").map((b) => (b as { text: string }).text)).toEqual([
      "Partie commune",
      "Partie automobilistes",
      "Partie garages",
    ]);
    expect(blocks.some((b) => b.kind === "h3" && b.text === "G3. Devis ferme")).toBe(true);
  });
});
