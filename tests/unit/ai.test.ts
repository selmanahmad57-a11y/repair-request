import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { analyze, estimateCost, loadPrompt, redactForAi, renderPrompt } from "@/lib/ai";
import { createFakeAiProvider } from "@/lib/ai/adapters/fake";
import { PromptNotFoundError } from "@/lib/ai/prompts";
import { REDACTED } from "@/lib/text/redact";
import { readSeedData } from "@/scripts/seed/data";

const platePattern = readSeedData().countries.find((c) => c.code === "FR")?.platePattern ?? "^$";
const prompt = { name: "issue-analysis", version: 2, text: "Analyse la panne." };
const schema = z.object({ items: z.array(z.string()), confidence: z.number().min(0).max(1) });

describe("IA — données personnelles", () => {
  it("redactForAi masque e-mail, téléphone et plaque avant tout envoi", () => {
    const text = redactForAi("Clio AB-123-CD, freins qui grincent, rappelez-moi au 06 12 34 56 78 ou a@b.fr", platePattern);
    expect(text).toBe(`Clio ${REDACTED.plate}, freins qui grincent, rappelez-moi au ${REDACTED.phone} ou ${REDACTED.email}`);
  });
});

describe("IA — analyse structurée (adaptateur factice)", () => {
  it("valide la réponse avec le schéma Zod et transmet le schéma JSON au fournisseur", async () => {
    const ai = createFakeAiProvider({ structured: { items: ["plaquettes"], confidence: 0.8 } });
    const result = await analyze(ai, { prompt, schema, text: redactForAi("ça grince", platePattern), images: [] });
    expect(result).toMatchObject({ ok: true, value: { items: ["plaquettes"], confidence: 0.8 } });
    expect(result.ok && result.call).toMatchObject({ provider: "fake", promptName: "issue-analysis", promptVersion: 2 });
    expect(ai.calls[0]).toMatchObject({ kind: "structured", text: "ça grince", images: 0, audio: false });
    const sent = ai.calls[0];
    expect(sent?.kind === "structured" && sent.jsonSchema).toMatchObject({ type: "object", required: ["items", "confidence"] });
  });

  it("réponse non conforme → invalid_output (mode dégradé), jamais de donnée non vérifiée", async () => {
    const ai = createFakeAiProvider({ structured: { items: "plaquettes", confidence: 3 } });
    expect(await analyze(ai, { prompt, schema })).toMatchObject({ ok: false, reason: "invalid_output" });
  });

  it("fournisseur indisponible → unavailable", async () => {
    const ai = createFakeAiProvider({ fail: "unavailable" });
    expect(await analyze(ai, { prompt, schema })).toEqual({ ok: false, reason: "unavailable", call: null });
    expect(await ai.transcribe({ audio: { contentType: "audio/webm", data: new Uint8Array([1]) } })).toMatchObject({ ok: false });
  });

  it("transcription et traduction factices", async () => {
    const ai = createFakeAiProvider({ transcript: { text: "الفرامل", language: "ar" } });
    expect(await ai.transcribe({ audio: { contentType: "audio/webm", data: new Uint8Array(4) } })).toMatchObject({
      ok: true,
      value: { text: "الفرامل", language: "ar" },
    });
    expect(await ai.translate({ text: redactForAi("الفرامل", platePattern), targetLanguage: "fr" })).toMatchObject({
      ok: true,
      value: { text: "[fr] الفرامل" },
    });
    expect(ai.calls.map((c) => c.kind)).toEqual(["transcribe", "translate"]);
  });
});

describe("IA — coût d'un appel", () => {
  it("tokens d'entrée et de sortie, plus l'audio à la minute", () => {
    const cost = estimateCost(
      { inputTokens: 2_000_000, outputTokens: 500_000, audioSeconds: 90 },
      { currency: "USD", inputPerMillionTokens: 0.1, outputPerMillionTokens: 0.4, audioPerMinute: 0.002 },
    );
    expect(cost.currency).toBe("USD");
    expect(cost.amount).toBeCloseTo(0.2 + 0.2 + 0.003, 10);
  });
});

describe("IA — prompts versionnés", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "prompts-"));
    await mkdir(path.join(dir, "issue-analysis"));
    await writeFile(path.join(dir, "issue-analysis", "v1.md"), "Version 1 : {{language}}\n");
    await writeFile(path.join(dir, "issue-analysis", "v2.md"), "Version 2 : {{ language }}, {{vehicle}}\n");
    await writeFile(path.join(dir, "issue-analysis", "notes.txt"), "ignoré");
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("charge la version demandée, ou la plus récente", async () => {
    expect(await loadPrompt("issue-analysis", 1, dir)).toEqual({ name: "issue-analysis", version: 1, text: "Version 1 : {{language}}" });
    expect((await loadPrompt("issue-analysis", undefined, dir)).version).toBe(2);
  });

  it("refuse un prompt ou une version inconnus, et un nom qui sort du dossier", async () => {
    await expect(loadPrompt("issue-analysis", 3, dir)).rejects.toBeInstanceOf(PromptNotFoundError);
    await expect(loadPrompt("absent", undefined, dir)).rejects.toBeInstanceOf(PromptNotFoundError);
    await expect(loadPrompt("../etc", undefined, dir)).rejects.toBeInstanceOf(PromptNotFoundError);
  });

  it("remplace les variables ; variable manquante ou inutilisée = erreur", async () => {
    const v2 = await loadPrompt("issue-analysis", 2, dir);
    expect(renderPrompt(v2, { language: "ar", vehicle: "Clio" }).text).toBe("Version 2 : ar, Clio");
    expect(() => renderPrompt(v2, { language: "ar" })).toThrow(/manquante/);
    expect(() => renderPrompt(v2, { language: "ar", vehicle: "Clio", extra: "x" })).toThrow(/inutilisées/);
  });
});
