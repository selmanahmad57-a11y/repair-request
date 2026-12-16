import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadPrompt } from "@/lib/ai";
import { createFakeAiProvider } from "@/lib/ai/adapters/fake";
import { createMemoryStorage } from "@/lib/storage/adapters/memory";
import type { Catalog } from "@/lib/catalog/applicability";

/**
 * Cahier des charges §12 (décision du 14/12/2026) : les photos ne sont JAMAIS envoyées à l'IA, seulement au garage.
 * Vérifié sur le vrai service (describeIssue), avec photos et message vocal : base, configuration, stockage et
 * fournisseur d'IA remplacés par des faux ; le faux fournisseur garde chaque appel reçu.
 */
const ai = vi.hoisted(() => ({ provider: null as ReturnType<typeof createFakeAiProvider> | null }));
const storage = vi.hoisted(() => ({ instance: null as ReturnType<typeof createMemoryStorage> | null }));

vi.mock("@/lib/ai/provider", async () => {
  const { loadPrompt: load } = await import("@/lib/ai");
  return { configuredPrompt: (name: string) => load(name, name === "issue-analysis" ? 3 : 2), getAiProvider: async () => ai.provider };
});
vi.mock("@/lib/storage/provider", () => ({ getStorage: async () => storage.instance }));
vi.mock("@/lib/config", () => ({
  getConfig: () => ({
    getCountry: async () => ({ defaultLanguage: "fr", currency: "EUR", platePattern: "^[A-Z]{2}-?\\d{3}-?[A-Z]{2}$" }),
    getSetting: async (key: string) => ({ "ai.max_proposals": 3, "ai.min_confidence": 0.5 })[key],
  }),
}));
const catalog: Catalog = {
  systems: [{ id: 1, key: "brakes", label: "Freinage", icon: "brake", examples: [] }],
  items: [{ id: 10, key: "brake_pads_front", systemId: 1, label: "Plaquettes de frein avant", energies: [] }],
  symptoms: [{ id: 20, key: "brake_noise", systemId: 1, label: "Bruit au freinage", energies: [], itemIds: [10], urgent: false }],
};
vi.mock("@/lib/catalog/repository", () => ({ loadCatalog: async () => catalog }));
const saved = vi.hoisted(() => ({ media: [] as { kind: string; storageKey: string }[], fail: false }));
vi.mock("@/lib/description/repository", () => ({
  saveDescriptionAnalysis: async () => {
    if (saved.fail) throw new Error("base indisponible");
    return 1;
  },
  saveRequestMedia: async (_: string, __: number, media: { kind: string; storageKey: string }[]) => {
    saved.media = media;
  },
}));

const { describeIssue } = await import("@/lib/description/service");

async function photo(color: string) {
  const data = new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: color } }).jpeg().toBuffer());
  return { data, contentType: "image/jpeg" as const, width: 8, height: 8 };
}

describe("§12 — aucune photo transmise à l'adaptateur IA", () => {
  beforeEach(() => {
    storage.instance = createMemoryStorage();
    saved.media = [];
    saved.fail = false;
  });

  it("texte + message vocal + 3 photos : photos stockées pour le garage, aucune image ni octet de photo reçu par l'IA", async () => {
    ai.provider = createFakeAiProvider({
      transcript: { text: "Ça grince au freinage", language: "fr" },
      structured: {
        detectedLanguage: "fr",
        garageTranslation: "Grincement au freinage.",
        proposals: [{ key: "symptom:brake_noise", confidence: 0.9 }],
        garageSheet: { symptoms: ["grincement"], context: [], probableParts: [], urgency: "high" },
        customerEstimate: null,
      },
    });
    const photos = await Promise.all(["#aa0000", "#00aa00", "#0000aa"].map(photo));
    const voice = { data: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 7, 7, 7]), contentType: "audio/webm" };
    await describeIssue(
      { id: "7c9e6679-7425-40de-944b-e07fc1f90ae7", countryCode: "FR", energy: "diesel", vehicle: "Renault Clio IV diesel" },
      { text: "Bruit depuis lundi.", media: { photos, voice } },
      "fr",
    );

    const calls = ai.provider.calls;
    expect(calls.map((call) => call.kind)).toEqual(["transcribe", "structured"]);
    for (const call of calls) {
      if (call.kind === "structured") {
        expect(call.images).toBe(0);
        expect(call.audio).toBe(false);
      }
      // Le seul fichier reçu est le message vocal (transcription), jamais une photo.
      if (call.kind === "transcribe") expect(call.contentType).toBe("audio/webm");
    }
    expect(JSON.stringify(calls)).not.toContain("image/jpeg");

    expect(saved.media.filter((m) => m.kind === "photo")).toHaveLength(3);
    expect(storage.instance!.keys().filter((key) => key.includes("/photo/"))).toHaveLength(3);
  });

  it("échec de l'enregistrement en base : les fichiers déjà écrits sont supprimés (aucun fichier orphelin)", async () => {
    ai.provider = createFakeAiProvider({
      structured: {
        detectedLanguage: "fr",
        garageTranslation: "Grincement.",
        proposals: [],
        garageSheet: { symptoms: [], context: [], probableParts: [], urgency: "low" },
        customerEstimate: null,
      },
    });
    saved.fail = true;
    const photos = await Promise.all(["#aa0000", "#00aa00"].map(photo));
    await expect(
      describeIssue(
        { id: "7c9e6679-7425-40de-944b-e07fc1f90ae7", countryCode: "FR", energy: "diesel", vehicle: "Renault Clio IV diesel" },
        { text: "Ça grince au freinage depuis lundi.", media: { photos, voice: null } },
        "fr",
      ),
    ).rejects.toThrow("base indisponible");
    expect(storage.instance!.keys()).toEqual([]);
  });

  it("le prompt d'analyse en service ne parle pas de photos", async () => {
    expect((await loadPrompt("issue-analysis", 3)).text.toLowerCase()).not.toContain("photo");
  });
});
