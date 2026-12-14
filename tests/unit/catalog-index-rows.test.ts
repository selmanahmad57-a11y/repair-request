import { describe, expect, it } from "vitest";
import { buildEntryRows } from "@/lib/catalog/index-rows";

describe("lignes d'index du catalogue (import et administration)", () => {
  it("libellés et synonymes indexés, normalisés, synonymes dédoublonnés", () => {
    const rows = buildEntryRows({
      type: "item",
      id: 7,
      labels: { fr: "Collecteur d'admission", ar: "مجمع السحب" },
      synonyms: { fr: ["pipe d'admission", "Pipe d’Admission", "collecteur d'admission", " "], ar: ["مشعب السحب"] },
    });
    expect(rows.translations).toHaveLength(2);
    expect(rows.synonyms.map((s) => s.term)).toEqual(["pipe d'admission", "مشعب السحب"]);
    expect(rows.searchEntries).toContainEqual({
      entityType: "item",
      entityId: 7,
      language: "fr",
      term: "pipe d'admission",
      isLabel: false,
      searchText: "pipe dadmission",
    });
    expect(rows.searchEntries.filter((e) => e.isLabel)).toHaveLength(2);
  });
});
