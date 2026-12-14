import type { AiCall, AiFailure, AiProvider, AiResult, Prompt } from "../types";

/**
 * Adaptateur factice, pour les tests : réponses fixées à la création, aucun appel réseau, coût nul.
 * `fail` simule un échec (mode dégradé) ; `calls` garde chaque appel pour vérifier ce qui a été envoyé.
 */
export interface FakeAiOptions {
  transcript?: { text: string; language: string | null };
  /** Réponse structurée renvoyée telle quelle (non vérifiée : c'est analyze qui la valide). */
  structured?: unknown;
  /** Traduction : par défaut « [langue] texte ». */
  translate?: (text: string, targetLanguage: string) => string;
  fail?: AiFailure;
}

export type FakeAiCall =
  | { kind: "transcribe"; contentType: string; bytes: number }
  | { kind: "translate"; text: string; targetLanguage: string }
  | { kind: "structured"; prompt: Prompt; text?: string; images: number; audio: boolean; jsonSchema: Record<string, unknown> };

export function createFakeAiProvider(options: FakeAiOptions = {}): AiProvider & { calls: FakeAiCall[] } {
  const calls: FakeAiCall[] = [];
  const call = (prompt?: Prompt): AiCall => ({
    provider: "fake",
    model: "fake",
    promptName: prompt?.name ?? null,
    promptVersion: prompt?.version ?? null,
    durationMs: 0,
    usage: { inputTokens: 0, outputTokens: 0, audioSeconds: 0 },
    // hardcode-ok: adaptateur factice, coût toujours nul
    cost: { amount: 0, currency: "USD" },
  });
  const answer = <T>(value: T, prompt?: Prompt): AiResult<T> =>
    options.fail ? { ok: false, reason: options.fail, call: null } : { ok: true, value, call: call(prompt) };

  return {
    name: "fake",
    calls,
    async transcribe({ audio }) {
      calls.push({ kind: "transcribe", contentType: audio.contentType, bytes: audio.data.byteLength });
      return answer(options.transcript ?? { text: "", language: null });
    },
    async translate({ text, targetLanguage, sourceLanguage }) {
      calls.push({ kind: "translate", text, targetLanguage });
      const translated = options.translate ? options.translate(text, targetLanguage) : `[${targetLanguage}] ${text}`;
      return answer({ text: translated, sourceLanguage: sourceLanguage ?? null });
    },
    async generateStructured({ prompt, text, images, audio, jsonSchema }) {
      calls.push({ kind: "structured", prompt, text, images: images?.length ?? 0, audio: audio !== undefined, jsonSchema });
      return answer(options.structured ?? null, prompt);
    },
  };
}
