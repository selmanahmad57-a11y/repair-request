import { describe, expect, it } from "vitest";
import { compareMessages, flattenMessages, placeholderNames } from "@/scripts/lib/i18n";
import { renderLocalesModule } from "@/scripts/lib/locales";

describe("flattenMessages", () => {
  it("aplatit les objets imbriqués en clés pointées", () => {
    expect([...flattenMessages({ a: { b: "x", c: { d: "y" } }, e: "z" }).keys()]).toEqual(["a.b", "a.c.d", "e"]);
  });
});

describe("placeholderNames", () => {
  it("extrait les arguments ICU de premier niveau", () => {
    expect(placeholderNames("Bonjour {name}, {count, plural, one {# devis} other {# devis de {garage}}}")).toEqual([
      "count",
      "name",
    ]);
    expect(placeholderNames("Aucun argument")).toEqual([]);
  });
});

describe("compareMessages", () => {
  it("ne signale rien quand les langues sont alignées", () => {
    expect(compareMessages({ fr: { a: "Bonjour {name}" }, ar: { a: "مرحبا {name}" } })).toEqual([]);
  });

  it("signale une clé manquante dans une langue", () => {
    const issues = compareMessages({ fr: { a: "x", b: "y" }, pt: { a: "x" } });
    expect(issues).toContainEqual(expect.objectContaining({ locale: "pt", key: "b", problem: "missing" }));
  });

  it("signale une traduction vide", () => {
    const issues = compareMessages({ fr: { a: "x" }, en: { a: "  " } });
    expect(issues).toContainEqual(expect.objectContaining({ locale: "en", key: "a", problem: "empty" }));
  });

  it("signale des arguments ICU différents", () => {
    const issues = compareMessages({ fr: { a: "{count} devis" }, en: { a: "{total} quotes" } });
    expect(issues).toContainEqual(expect.objectContaining({ locale: "en", key: "a", problem: "placeholders" }));
  });
});

describe("renderLocalesModule", () => {
  it("produit un module stable", () => {
    expect(renderLocalesModule(["ar", "fr"])).toContain('export const locales = ["ar","fr"] as const;');
  });
});
