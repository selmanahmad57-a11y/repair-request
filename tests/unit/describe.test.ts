import { describe, expect, it } from "vitest";
import { loadPrompt, renderPrompt } from "@/lib/ai";
import { createDevFakeAiProvider, FAKE_TRANSCRIPT } from "@/lib/ai/adapters/dev-fake";
import { createFakeAiProvider } from "@/lib/ai/adapters/fake";
import { analyzeDescription, combinedText, selectProposals, VOICE_MARKER, type DescriptionInput } from "@/lib/description/analyze";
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
  it("chaque prompt (toutes versions) attend exactement les variables fournies par le code", async () => {
    for (const version of [1, 2]) {
      const analysis = await loadPrompt("issue-analysis", version);
      expect(() =>
        renderPrompt(analysis, { vehicle: "v", garage_language: "fr", customer_language: "ar", currency: "EUR", max_proposals: "3", catalog: "- x" }),
      ).not.toThrow();
      const transcription = await loadPrompt("transcription", version);
      expect(() => renderPrompt(transcription, { language_hint: "ar" })).not.toThrow();
    }
    const translation = await loadPrompt("translation", 1);
    expect(() => renderPrompt(translation, { target_language: "fr" })).not.toThrow();
  });

  it("v2 : message vocal et photos annoncés ; jamais lire une plaque ou une personne sur une photo", async () => {
    const analysis = await loadPrompt("issue-analysis", 2);
    expect(analysis.text).toContain(`"${VOICE_MARKER}"`);
    expect(analysis.text).toMatch(/Never read, transcribe or mention a licence plate, a person/);
    expect((await loadPrompt("transcription", 2)).text).toMatch(/\[phone\].*\[email\].*\[plate\].*\[name\]/s);
  });
});

describe("F3 — message vocal et photos (S12)", () => {
  const voice = { contentType: "audio/webm", data: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]) };
  const photo = { contentType: "image/jpeg", data: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]) };

  it("transcription nettoyée (téléphone, plaque) avant l'analyse ; photos transmises ; texte et transcription séparés", async () => {
    const ai = createFakeAiProvider({
      transcript: { text: "Ça grince au freinage, ma plaque AB-123-CD, rappelez-moi au 06 12 34 56 78", language: "fr" },
      structured: output([{ key: "symptom:brake_noise", confidence: 0.9 }]),
    });
    const prompt = await loadPrompt("issue-analysis", 2);
    const result = await analyzeDescription(
      { ...input, text: "Depuis lundi.", voice, photos: [photo, photo] },
      { provider: ai, prompt, entries, maxProposals: 2, minConfidence: 0.5 },
    );
    expect(ai.calls.map((c) => c.kind)).toEqual(["transcribe", "structured"]);
    const sent = ai.calls[1];
    expect(sent?.kind === "structured" && sent.text).toBe(
      `Depuis lundi.\n\n${VOICE_MARKER}\nÇa grince au freinage, ma plaque ${REDACTED.plate}, rappelez-moi au ${REDACTED.phone}`,
    );
    expect(sent?.kind === "structured" && sent.images).toBe(2);
    expect(sent?.kind === "structured" && sent.audio).toBe(false);
    expect(result).toMatchObject({ status: "analyzed", description: "Depuis lundi.", transcriptFailure: null });
    expect(result.transcript).toBe(`Ça grince au freinage, ma plaque ${REDACTED.plate}, rappelez-moi au ${REDACTED.phone}`);
    expect(result.calls).toHaveLength(2);
  });

  it("photos seules : analyse sans texte ; IA indisponible → dégradé sans traduction (rien à traduire)", async () => {
    const prompt = await loadPrompt("issue-analysis", 2);
    const ok = createFakeAiProvider({ structured: output([]) });
    const alone = await analyzeDescription({ ...input, text: "  ", photos: [photo] }, { provider: ok, prompt, entries, maxProposals: 2, minConfidence: 0.5 });
    expect(ok.calls[0]).toMatchObject({ kind: "structured", text: undefined, images: 1 });
    expect(alone).toMatchObject({ status: "to_clarify", description: "", transcript: null });
    const down = createFakeAiProvider({ fail: "unavailable" });
    const degraded = await analyzeDescription({ ...input, text: "", photos: [photo] }, { provider: down, prompt, entries, maxProposals: 2, minConfidence: 0.5 });
    expect(degraded).toMatchObject({ status: "degraded", garageTranslation: null, failure: "unavailable" });
    expect(down.calls.map((c) => c.kind)).toEqual(["structured"]);
  });

  it("transcription indisponible : le message reste joint, l'analyse se fait sur le texte saisi", async () => {
    const prompt = await loadPrompt("issue-analysis", 2);
    const unavailable = { contentType: "audio/webm", data: new Uint8Array(Buffer.from("....[ia-indisponible]....")) };
    const result = await analyzeDescription(
      { ...input, text: "Les plaquettes de frein avant font du bruit", voice: unavailable },
      { provider: createDevFakeAiProvider(), prompt, entries, maxProposals: 3, minConfidence: 0.5 },
    );
    expect(result).toMatchObject({ status: "analyzed", transcript: null, transcriptFailure: "unavailable" });
  });

  it("adaptateur factice : transcription fixe, nettoyée ; texte combiné vide → undefined", async () => {
    const prompt = await loadPrompt("issue-analysis", 2);
    const result = await analyzeDescription(
      { ...input, text: "", voice },
      { provider: createDevFakeAiProvider(), prompt, entries, maxProposals: 3, minConfidence: 0.5 },
    );
    expect(FAKE_TRANSCRIPT).toMatch(/06 12 34 56 78/);
    expect(result.transcript).toContain(REDACTED.phone);
    expect(result.transcript).not.toMatch(/06 12/);
    expect(combinedText("" as never, null)).toBeUndefined();
  });
});
