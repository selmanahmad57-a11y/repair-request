import { describe, expect, it } from "vitest";
import { settingSchemas } from "@/lib/config/settings";
import { removeStopWords, stopWordPattern, stopWordSet } from "@/lib/catalog/stop-words";
import { normalizeText } from "@/lib/text/normalize";
import { readSeedData } from "@/scripts/seed/data";

const seed = new Map(readSeedData().settings.map((setting) => [setting.key, setting.value]));
const stopWords = settingSchemas["search.stop_words"].parse(seed.get("search.stop_words"));

/** Même opération que la requête SQL (regexp_replace PostgreSQL), rejouée en JavaScript pour comparer. */
function stripLikeSql(text: string, pattern: string | null): string {
  if (!pattern) return text;
  return ` ${text} `.replace(new RegExp(pattern, "g"), "").trim();
}

describe("F2 — mots vides de la recherche du catalogue (search.stop_words)", () => {
  it("« ça grince quand je freine » cherche « grince freine », accents et apostrophes compris", () => {
    const fr = stopWordSet(stopWords.fr ?? []);
    expect(removeStopWords(normalizeText("Ça grince quand je freine"), fr)).toBe("grince freine");
    expect(removeStopWords(normalizeText("J'ai un voyant allumé"), fr)).toBe("voyant allume");
    expect(removeStopWords(normalizeText("je"), fr)).toBe("");
  });

  it("4 langues livrées, mots normalisés (arabe : variantes de lettres unifiées)", () => {
    expect(Object.keys(stopWords).sort()).toEqual(["ar", "en", "fr", "pt"]);
    expect(removeStopWords(normalizeText("it squeaks when I brake"), stopWordSet(stopWords.en ?? []))).toBe("squeaks brake");
    expect(removeStopWords(normalizeText("o carro não arranca"), stopWordSet(stopWords.pt ?? []))).toBe("carro nao arranca");
    expect(removeStopWords(normalizeText("صوت عند الفرملة"), stopWordSet(stopWords.ar ?? []))).toBe(normalizeText("صوت الفرملة"));
  });

  it("le motif SQL retire les mêmes mots que la requête, sans toucher aux mots qui les contiennent", () => {
    const fr = stopWordSet(stopWords.fr ?? []);
    const pattern = stopWordPattern(fr);
    for (const text of ["la voiture tire a gauche", "bruit au freinage", "frein qui grince", "le la les", "levier"]) {
      expect(stripLikeSql(text, pattern).split(" ").filter(Boolean).join(" ")).toBe(removeStopWords(text, fr));
    }
    expect(stopWordPattern(new Set())).toBeNull();
  });
});
