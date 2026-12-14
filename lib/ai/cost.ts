import type { AiUsage, ModelPrice } from "./types";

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
