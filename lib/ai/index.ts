import { z } from "zod";
import { redactPersonalData } from "@/lib/text/redact";
import type { AiProvider, AiResult, AiUsage, MediaInput, ModelPrice, Prompt, RedactedText } from "./types";

export type * from "./types";
export { loadPrompt, renderPrompt } from "./prompts";

/** Seule façon d'obtenir un RedactedText : e-mails, téléphones et plaques (format du pays) masqués. */
export function redactForAi(text: string, platePattern: string): RedactedText {
  return redactPersonalData(text, platePattern) as RedactedText;
}

// hardcode-ok: conversion d'unités (tokens par million)
const TOKENS_PER_MILLION = 1_000_000;
// hardcode-ok: conversion d'unités (secondes par minute)
const SECONDS_PER_MINUTE = 60;

/** Coût d'un appel d'après sa consommation et le prix du modèle. */
export function estimateCost(usage: AiUsage, price: ModelPrice): { amount: number; currency: string } {
  const amount =
    (usage.inputTokens * price.inputPerMillionTokens + usage.outputTokens * price.outputPerMillionTokens) / TOKENS_PER_MILLION +
    (usage.audioSeconds / SECONDS_PER_MINUTE) * price.audioPerMinute;
  return { amount, currency: price.currency };
}

/**
 * Analyse structurée : le schéma Zod est converti en schéma JSON pour le fournisseur, puis la réponse est validée par
 * ce même schéma. Réponse non conforme → échec « invalid_output » (mode dégradé), jamais de donnée non vérifiée.
 */
export async function analyze<S extends z.ZodType>(
  provider: AiProvider,
  input: { prompt: Prompt; schema: S; text?: RedactedText; images?: MediaInput[]; audio?: MediaInput },
): Promise<AiResult<z.output<S>>> {
  const jsonSchema = z.toJSONSchema(input.schema) as Record<string, unknown>;
  const result = await provider.generateStructured({
    prompt: input.prompt,
    text: input.text,
    images: input.images,
    audio: input.audio,
    jsonSchema,
  });
  if (!result.ok) return result;
  const parsed = input.schema.safeParse(result.value);
  if (!parsed.success) return { ok: false, reason: "invalid_output", call: result.call };
  return { ok: true, value: parsed.data, call: result.call };
}
