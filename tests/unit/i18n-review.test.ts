import { describe, expect, it } from "vitest";
import { balanced, flatten, parseCsv, placeholders, readReviewCsv, setMessage, toCsv, type ReviewRow } from "@/scripts/i18n-review/lib";

describe("relecture des traductions (S19)", () => {
  it("aplatit les messages et remplace une clé existante seulement", () => {
    const messages = { A: { b: "x", c: { d: "y" } }, e: "z" };
    expect([...flatten(messages)]).toEqual([
      ["A.b", "x"],
      ["A.c.d", "y"],
      ["e", "z"],
    ]);
    expect(setMessage(messages, "A.c.d", "nouveau")).toBe(true);
    expect(messages.A.c.d).toBe("nouveau");
    expect(setMessage(messages, "A.c.inconnu", "x")).toBe(false);
    expect(setMessage(messages, "A.c", "x")).toBe(false);
  });

  it("variables ICU de premier niveau et accolades", () => {
    expect(placeholders("Bonjour {name}, {count, plural, one {# devis} other {# devis}}")).toEqual(["count", "name"]);
    expect(placeholders("Sans variable")).toEqual([]);
    expect(balanced("{a} {b, plural, other {#}}")).toBe(true);
    expect(balanced("{a")).toBe(false);
    expect(balanced("a}")).toBe(false);
  });

  it("CSV : aller-retour avec virgules, guillemets, retours à la ligne, arabe ; point-virgule accepté", () => {
    const rows: ReviewRow[] = [
      { source: "interface", key: "A.b", french: 'Il a dit "oui", puis\nnon', current: "قال \"نعم\"", proposed: "", comment: "" },
      { source: "catalogue", key: "items.turbo.synonyms", french: "turbo ; turbocompresseur", current: "", proposed: "توربو", comment: "à vérifier" },
    ];
    const csv = toCsv(rows);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(readReviewCsv(csv)).toEqual(rows);
    const semicolon = "source;clé;français;traduction actuelle;correction proposée;commentaire\r\ninterface;A.b;x;y;z;\r\n";
    expect(parseCsv(semicolon)[1]).toEqual(["interface", "A.b", "x", "y", "z", ""]);
  });

  it("refuse un fichier dont l'en-tête a été modifié", () => {
    expect(() => readReviewCsv("source,key\r\ninterface,A\r\n")).toThrow(/En-tête inattendu/);
  });
});
