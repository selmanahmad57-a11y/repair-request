import { describe, expect, it } from "vitest";
import {
  ademeVariant,
  applyCuration,
  buildWikidataModels,
  collectWikidataItems,
  frenchNumber,
  groupRomanGenerations,
  latestGeneration,
  mergeAdemeVariants,
  mergeDuplicateNames,
  normalizeName,
  parseCsv,
  readableCase,
  splitRomanSuffix,
  stripBrand,
  wikidataYear,
  type Energy,
  type SnapshotMake,
  type SnapshotModel,
  type SparqlBinding,
} from "@/scripts/vehicles/lib/transform";

const uri = (id: string) => ({ type: "uri", value: `http://www.wikidata.org/entity/${id}` });
const lit = (value: string) => ({ type: "literal", value });
const RENAULT = { key: "renault", name: "Renault", wikidataIds: ["Q6686"] };

function model(name: string, extra: Partial<SnapshotModel> = {}): SnapshotModel {
  return { externalId: `wd:${name}`, source: "wikidata", name, yearStart: null, yearEnd: null, generations: [], variants: [], ...extra };
}

describe("texte", () => {
  it("normalise sans accents ni ponctuation", () => {
    expect(normalizeName("Mégane E-Tech")).toBe(normalizeName("MEGANE E-TECH"));
  });
  it("retire la marque en tête", () => {
    expect(stripBrand("Renault Clio IV", ["Renault"])).toBe("Clio IV");
    expect(stripBrand("Renault", ["Renault"])).toBe("Renault");
  });
  it("rend lisibles les libellés ADEME", () => {
    expect(readableCase("MEGANE E-TECH ELECTRIC")).toBe("Megane E-Tech Electric");
    expect(readableCase("ID.3 PRO")).toBe("ID.3 Pro");
  });
  it("lit un numéro de génération romain", () => {
    expect(splitRomanSuffix("Clio IV")).toEqual({ base: "Clio", ordinal: 4 });
    expect(splitRomanSuffix("Clio V6")).toBeNull();
    expect(splitRomanSuffix("208")).toBeNull();
  });
  it("lit les années Wikidata et les nombres français", () => {
    expect(wikidataYear("+2012-00-00T00:00:00Z")).toBe(2012);
    expect(wikidataYear(undefined)).toBeNull();
    expect(frenchNumber("96,000")).toBe(96);
    expect(frenchNumber("0")).toBeNull();
    expect(frenchNumber("")).toBeNull();
  });
});

describe("Wikidata", () => {
  const rows: SparqlBinding[] = [
    { m: uri("Q1"), fr: lit("Renault Clio"), brandOf: uri("Q6686") },
    { m: uri("Q2"), fr: lit("Renault Clio IV"), series: uri("Q1"), y1: lit("+2012-00-00T00:00:00Z"), e3: lit("+2019-00-00T00:00:00Z") },
    { m: uri("Q3"), fr: lit("Renault Clio V"), series: uri("Q1"), y1: lit("+2019-00-00T00:00:00Z") },
    { m: uri("Q4"), fr: lit("Renault Juvaquatre"), y3: lit("+1937-00-00T00:00:00Z"), e1: lit("+1960-00-00T00:00:00Z") },
    { m: uri("Q5"), fr: lit("Renault Twin'Z"), excl: uri("Q850270") },
    { m: uri("Q6"), fr: lit("Lincoln Truc"), brandOf: uri("Q999") },
    { m: uri("Q7"), fr: lit("Renault Kadjar") },
  ];
  const models = buildWikidataModels(collectWikidataItems(rows), RENAULT, new Map(), 1990);
  const byName = new Map(models.map((m) => [m.name, m]));

  it("fait d'une série un modèle et de ses membres des générations", () => {
    const clio = byName.get("Clio");
    expect(clio?.generations.map((g) => g.name)).toEqual(["Clio IV", "Clio V"]);
    expect(clio?.yearStart).toBe(2012);
    expect(clio?.yearEnd).toBeNull();
  });
  it("garde les modèles sans date, écarte ceux sortis avant l'année minimale", () => {
    expect(byName.has("Kadjar")).toBe(true);
    expect(byName.has("Juvaquatre")).toBe(false);
  });
  it("écarte concept-cars et modèles d'une autre marque", () => {
    expect(byName.has("Twin'Z")).toBe(false);
    expect([...byName.keys()].some((name) => name.includes("Lincoln"))).toBe(false);
  });
});

describe("nettoyage et regroupement", () => {
  const curation = { excludeNamePatterns: ["^Q\\d+$", "^type\\s", "\\bconcept\\b"], excludeByBrand: { renault: ["Frégate"] } };

  it("applique motifs, exclusions par marque et autres marques", () => {
    const kept = applyCuration(
      [model("Type AB"), model("Q123"), model("Frégate"), model("Dacia Logan"), model("Clio")],
      "renault",
      curation,
      ["Dacia"],
    );
    expect(kept.map((m) => m.name)).toEqual(["Clio"]);
  });

  it("regroupe « 208 I » et « 208 II » sous « 208 »", () => {
    const grouped = groupRomanGenerations([model("208 II"), model("208 I"), model("2008")], "peugeot");
    expect(grouped.map((m) => m.name)).toEqual(["2008", "208"]);
    expect(grouped.find((m) => m.name === "208")?.generations.map((g) => g.name)).toEqual(["208 I", "208 II"]);
  });

  it("ajoute une génération isolée à la série existante", () => {
    const clio = model("Clio", { generations: [{ externalId: "wd:g4", name: "Clio IV", yearStart: 2012, yearEnd: 2019, variants: [] }] });
    const grouped = groupRomanGenerations([clio, model("Clio VI")], "renault");
    expect(grouped).toHaveLength(1);
    expect(grouped[0]?.generations.map((g) => g.name)).toEqual(["Clio IV", "Clio VI"]);
  });

  it("fusionne les doublons de nom en gardant celui qui a des générations", () => {
    const withGen = model("Arkana", { externalId: "wd:a1", generations: [{ externalId: "wd:g", name: "Arkana II", yearStart: null, yearEnd: null, variants: [] }] });
    const merged = mergeDuplicateNames([model("Arkana", { externalId: "wd:a2" }), withGen]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.externalId).toBe("wd:a1");
  });

  it("choisit la génération la plus récente par numéro", () => {
    const m = model("208", {
      generations: [
        { externalId: "a", name: "208 II", yearStart: null, yearEnd: null, variants: [] },
        { externalId: "b", name: "208 I", yearStart: null, yearEnd: null, variants: [] },
      ],
    });
    expect(latestGeneration(m)?.name).toBe("208 II");
  });
});

describe("ADEME", () => {
  const energyMap: Record<string, Energy> = { GAZOLE: "diesel", ELECTRIC: "electric" };
  const csv = [
    'Marque;"Libellé modèle";"Description Commerciale";Energie;Cylindrée;"Puissance maximale";"Puissance nominale électrique"',
    'RENAULT;CLIO;"CLIO Blue dCi 100";GAZOLE;1461;"74,000";',
    'RENAULT;ZOE;"ZOE R135";ELECTRIC;0;;"100,000"',
    'RENAULT;CLIO;"CLIO GNV";GNV;999;"70,000";',
    'RENAULT;"ARKANA";"ARKANA hybride";GAZOLE;1500;"100,000";',
  ].join("\n");
  const rows = parseCsv(csv, ";").map((row) => ademeVariant(row, energyMap));

  it("convertit énergie, cylindrée et puissance ; ignore les énergies non couvertes", () => {
    expect(rows[0]?.variant).toMatchObject({ energy: "diesel", displacementCc: 1461, powerKw: 74, label: "Clio Blue dCi 100" });
    expect(rows[1]?.variant).toMatchObject({ energy: "electric", displacementCc: null, powerKw: 100 });
    expect(rows[2]).toBeNull();
  });

  it("rattache les versions à la génération la plus récente et crée les modèles absents", () => {
    const make: SnapshotMake = {
      key: "renault",
      name: "Renault",
      sortOrder: 1,
      models: [
        model("Clio", {
          generations: [
            { externalId: "g4", name: "Clio IV", yearStart: 2012, yearEnd: 2019, variants: [] },
            { externalId: "g5", name: "Clio V", yearStart: 2019, yearEnd: null, variants: [] },
          ],
        }),
        model("Zoe"),
      ],
    };
    const created = mergeAdemeVariants(make, rows.filter((r) => r !== null));
    expect(created).toBe(1);
    const clio = make.models.find((m) => m.name === "Clio");
    expect(clio?.generations.find((g) => g.name === "Clio V")?.variants).toHaveLength(1);
    expect(make.models.find((m) => m.name === "Zoe")?.variants).toHaveLength(1);
    expect(make.models.find((m) => m.name === "Arkana")?.source).toBe("ademe");
  });

  it("produit des identifiants stables", () => {
    const again = parseCsv(csv, ";").map((row) => ademeVariant(row, energyMap));
    expect(again[0]?.variant.externalId).toBe(rows[0]?.variant.externalId);
  });
});

describe("modèles partagés entre marques", () => {
  it("garde un élément dans la marque la mieux classée", async () => {
    const { dedupeAcrossMakes } = await import("@/scripts/vehicles/lib/transform");
    const shared = model("C-Crosser", { externalId: "wd:Q42" });
    const makes: SnapshotMake[] = [
      { key: "citroen", name: "Citroën", sortOrder: 4, models: [shared] },
      { key: "peugeot", name: "Peugeot", sortOrder: 2, models: [model("4007", { externalId: "wd:Q42" }), model("208")] },
    ];
    expect(dedupeAcrossMakes(makes)).toBe(1);
    expect(makes[0]?.models).toHaveLength(0);
    expect(makes[1]?.models.map((m) => m.name)).toEqual(["4007", "208"]);
  });
});

describe("génération la plus récente", () => {
  it("préfère la génération en cours datée à une variante sans numéro", () => {
    const clio = model("Clio", {
      generations: [
        { externalId: "a", name: "Clio IV", yearStart: 2012, yearEnd: 2019, variants: [] },
        { externalId: "b", name: "Clio V", yearStart: 2019, yearEnd: null, variants: [] },
        { externalId: "c", name: "Clio V6", yearStart: null, yearEnd: null, variants: [] },
      ],
    });
    expect(latestGeneration(clio)?.name).toBe("Clio V");
  });
});

describe("élément à la fois modèle et génération", () => {
  it("le garde comme génération", async () => {
    const { dedupeAcrossMakes } = await import("@/scripts/vehicles/lib/transform");
    const clio = model("Clio", { generations: [{ externalId: "wd:Q3", name: "Clio III", yearStart: 2005, yearEnd: null, variants: [] }] });
    const make: SnapshotMake = { key: "renault", name: "Renault", sortOrder: 1, models: [model("Clio III", { externalId: "wd:Q3" }), clio] };
    dedupeAcrossMakes([make]);
    expect(make.models.map((m) => m.name)).toEqual(["Clio"]);
    expect(make.models[0]?.generations.map((g) => g.name)).toEqual(["Clio III"]);
  });
});
