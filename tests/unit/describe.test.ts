import { describe, expect, it } from "vitest";
import { loadPrompt, renderPrompt } from "@/lib/ai";
import { createDevFakeAiProvider } from "@/lib/ai/adapters/dev-fake";
import { createFakeAiProvider } from "@/lib/ai/adapters/fake";
import { analyzeDescription, selectProposals, type DescriptionInput } from "@/lib/description/analyze";
import { catalogPromptLines, parseCatalogPromptLines, type CatalogEntry } from "@/lib/description/catalog-context";
import { REDACTED } from "@/lib/text/redact";
import { readSeedData } from "@/scripts/seed/data";

const platePattern = readSeedData().countries.find((c) => c.code === "FR")?.platePattern ?? "^$";
const entries: CatalogEntry[] = [
  { key: "symptom:brake_noise", label: "Bruit au freinage", systemKey: "brakes", systemLabel: "Freinage" },
  { key: "item:brake_pads_front", label: "Plaquettes de frein avant", systemKey: "brakes", systemLabel: "Freinage" },
  { key: "item:battery", label: "Batterie", systemKey: "electrical", systemLabel: "Électricité" },
];
const input: DescriptionInput = {
  text: "Ça grince quand je freine depuis une semaine, plaque AB-123-CD, appelez-moi au 06 12 34 56 78",
  vehicle: "Renault Clio IV diesel",
  customerLanguage: "fr",
  garageLanguage: "fr",
  currency: "EUR",
  platePattern,
};
const sheet = { symptoms: ["grincement au freinage"], context: ["depuis une semaine"], probableParts: ["plaquettes"], urgency: "high" };
const output = (proposals: { key: string; confidence: number }[]) => ({
  detectedLanguage: "fr",
  garageTranslation: "Grincement au freinage depuis une semaine.",
  proposals,
  garageSheet: sheet,
  customerEstimate: { probableCause: "Plaquettes usées", priceMin: 90, priceMax: 180 },
});

async function run(provider: ReturnType<typeof createFakeAiProvider>, text = input.text) {
  const prompt = await loadPrompt("issue-analysis", 1);
  return analyzeDescription({ ...input, text }, { provider, prompt, entries, maxProposals: 2, minConfidence: 0.5 });
}

describe("F3 — description libre : analyse", () => {
  it("texte nettoyé avant l'envoi : ni plaque ni téléphone ne partent à l'IA ni ne sont conservés", async () => {
    const ai = createFakeAiProvider({ structured: output([{ key: "symptom:brake_noise", confidence: 0.9 }]) });
    const result = await run(ai);
    const sent = ai.calls[0];
    expect(sent?.kind === "structured" && sent.text).toBe(
      `Ça grince quand je freine depuis une semaine, plaque ${REDACTED.plate}, appelez-moi au ${REDACTED.phone}`,
    );
    expect(result.description).not.toMatch(/AB-123-CD|06 12/);
    expect(JSON.stringify(ai.calls)).not.toMatch(/AB-123-CD|06 12 34/);
  });

  it("prompt versionné rendu avec le véhicule, les langues, la monnaie et le catalogue", async () => {
    const ai = createFakeAiProvider({ structured: output([]) });
    await run(ai);
    const sent = ai.calls[0];
    expect(sent?.kind).toBe("structured");
    if (sent?.kind !== "structured") return;
    expect(sent.prompt).toMatchObject({ name: "issue-analysis", version: 1 });
    expect(sent.prompt.text).toContain("Vehicle: Renault Clio IV diesel");
    expect(sent.prompt.text).toContain("- item:brake_pads_front | Plaquettes de frein avant | Freinage");
    expect(sent.prompt.text).not.toMatch(/\{\{/);
    expect(sent.jsonSchema).toMatchObject({ type: "object" });
  });

  it("analysée : propositions connues, triées, au-dessus du seuil, au plus le maximum ; fiche et estimation gardées", async () => {
    const ai = createFakeAiProvider({
      structured: output([
        { key: "item:brake_pads_front", confidence: 0.7 },
        { key: "symptom:inconnu", confidence: 0.99 },
        { key: "symptom:brake_noise", confidence: 0.9 },
        { key: "item:battery", confidence: 0.2 },
      ]),
    });
    const result = await run(ai);
    expect(result.status).toBe("analyzed");
    expect(result.proposals).toEqual([
      { key: "symptom:brake_noise", confidence: 0.9 },
      { key: "item:brake_pads_front", confidence: 0.7 },
    ]);
    expect(result.garageSheet?.urgency).toBe("high");
    expect(result.customerEstimate).toEqual({ probableCause: "Plaquettes usées", priceMin: 90, priceMax: 180 });
    expect(result.calls).toHaveLength(1);
  });

  it("confiance faible : « à préciser », traduction conservée", async () => {
    const result = await run(createFakeAiProvider({ structured: output([{ key: "item:battery", confidence: 0.3 }]) }));
    expect(result).toMatchObject({ status: "to_clarify", proposals: [], garageTranslation: "Grincement au freinage depuis une semaine." });
  });

  it("réponse hors schéma (fourchette inversée) : mode dégradé, description + traduction simple", async () => {
    const bad = { ...output([]), customerEstimate: { probableCause: "x", priceMin: 200, priceMax: 100 } };
    const result = await run(createFakeAiProvider({ structured: bad }));
    expect(result).toMatchObject({ status: "degraded", failure: "invalid_output", proposals: [], garageSheet: null, customerEstimate: null });
    expect(result.garageTranslation).toMatch(/^\[fr\] Ça grince/);
  });

  it("IA indisponible : mode dégradé sans traduction, la description reste", async () => {
    const result = await run(createFakeAiProvider({ fail: "unavailable" }));
    expect(result).toMatchObject({ status: "degraded", failure: "unavailable", garageTranslation: null, calls: [] });
    expect(result.description).toContain("Ça grince");
  });

  it("selectProposals garde la meilleure confiance d'une clé en double", () => {
    const known = new Set(["a", "b"]);
    expect(selectProposals([{ key: "a", confidence: 0.6 }, { key: "a", confidence: 0.8 }, { key: "b", confidence: 0.5 }], known, 0.5, 3)).toEqual([
      { key: "a", confidence: 0.8 },
      { key: "b", confidence: 0.5 },
    ]);
  });
});

describe("F3 — catalogue dans le prompt et adaptateur factice de développement", () => {
  it("lignes du catalogue lisibles dans les deux sens", () => {
    expect(parseCatalogPromptLines(catalogPromptLines(entries))).toEqual(entries.map(({ key, label }) => ({ key, label })));
  });

  it("propose les entrées dont des mots figurent dans la description ; rien pour un texte sans rapport", async () => {
    const prompt = await loadPrompt("issue-analysis", 1);
    const run = (text: string) =>
      analyzeDescription({ ...input, text }, { provider: createDevFakeAiProvider(), prompt, entries, maxProposals: 3, minConfidence: 0.5 });
    const matched = await run("Les plaquettes de frein avant font du bruit au freinage");
    expect(matched.status).toBe("analyzed");
    expect(matched.proposals[0]?.key).toBe("item:brake_pads_front");
    expect(matched.customerEstimate).not.toBeNull();
    expect((await run("السيارة لا تعمل منذ الصباح")).status).toBe("to_clarify");
    expect(await run("test [ia-indisponible] test")).toMatchObject({ status: "degraded", failure: "unavailable" });
    expect(await run("test [ia-invalide] test")).toMatchObject({ status: "degraded", failure: "invalid_output" });
  });
});

describe("prompts versionnés de l'IA", () => {
  it("chaque prompt attend exactement les variables fournies par le code", async () => {
    const analysis = await loadPrompt("issue-analysis", 1);
    expect(() =>
      renderPrompt(analysis, { vehicle: "v", garage_language: "fr", customer_language: "ar", currency: "EUR", max_proposals: "3", catalog: "- x" }),
    ).not.toThrow();
    const translation = await loadPrompt("translation", 1);
    const transcription = await loadPrompt("transcription", 1);
    expect(() => renderPrompt(translation, { target_language: "fr" })).not.toThrow();
    expect(() => renderPrompt(transcription, { language_hint: "ar" })).not.toThrow();
  });
});
