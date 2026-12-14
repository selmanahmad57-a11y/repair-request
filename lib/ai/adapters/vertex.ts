import { z } from "zod";
import { estimateCost } from "../cost";
import { renderPrompt } from "../prompts";
import type { AiCall, AiFailure, AiProvider, AiResult, MediaInput, ModelPrice, Prompt } from "../types";
import { createTokenSource, type ServiceAccount } from "./google-auth";

/**
 * IA — Gemini sur Vertex AI, multirégion UE (cahier des charges, annexe A). Vérifié le 14/12/2026 sur
 * docs.cloud.google.com (model-reference/inference, learn/locations, control-generated-output) :
 * - POST {VERTEX_API_URL}/projects/{projet}/locations/{eu}/publishers/google/models/{modèle}:generateContent,
 *   hôte de la multirégion UE : https://aiplatform.eu.rep.googleapis.com ; jeton OAuth du compte de service ;
 * - corps : systemInstruction { parts: [{ text }] }, contents [{ role: "user", parts: [{ text } | { inlineData }] }],
 *   generationConfig { responseMimeType: "application/json", responseSchema } (sous-ensemble OpenAPI du schéma) ;
 * - réponse : candidates[0].content.parts[].text, finishReason, usageMetadata { promptTokenCount, candidatesTokenCount }.
 * Aucune donnée n'est utilisée pour l'entraînement (gouvernance des données Vertex AI). Les erreurs ne sont jamais
 * journalisées avec le contenu envoyé.
 */
const SCHEMA_KEYS = new Set([
  "type",
  "format",
  "description",
  "nullable",
  "enum",
  "properties",
  "required",
  "items",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "anyOf",
]);

/**
 * Schéma JSON (z.toJSONSchema) → sous-ensemble accepté par Vertex AI : mots-clés non pris en charge retirés
 * ($schema, additionalProperties, pattern…), « anyOf [X, null] » remplacé par X avec nullable: true.
 */
export function toVertexSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toVertexSchema);
  if (!schema || typeof schema !== "object") return schema;
  const source = schema as Record<string, unknown>;
  if (Array.isArray(source.anyOf)) {
    const options = source.anyOf as Record<string, unknown>[];
    const nonNull = options.filter((option) => option.type !== "null");
    if (nonNull.length === 1 && nonNull.length < options.length) {
      return { ...(toVertexSchema(nonNull[0]) as object), nullable: true };
    }
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (!SCHEMA_KEYS.has(key)) continue;
    if (key === "properties" && value && typeof value === "object") {
      result.properties = Object.fromEntries(Object.entries(value).map(([name, sub]) => [name, toVertexSchema(sub)]));
    } else if (key === "items" || key === "anyOf") {
      result[key] = toVertexSchema(value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

const responseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({ parts: z.array(z.object({ text: z.string().optional() })) }).optional(),
        finishReason: z.string().optional(),
      }),
    )
    .default([]),
  usageMetadata: z.object({ promptTokenCount: z.number().optional(), candidatesTokenCount: z.number().optional() }).optional(),
  modelVersion: z.string().optional(),
});

const REFUSED = /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/;

const transcriptionSchema = z.object({ text: z.string(), language: z.string().regex(/^[a-z]{2,3}$/).nullable() });
const translationSchema = z.object({ text: z.string().min(1), sourceLanguage: z.string().regex(/^[a-z]{2,3}$/).nullable() });

export interface VertexOptions {
  apiUrl: string;
  projectId: string;
  location: string;
  model: string;
  account: ServiceAccount;
  price: ModelPrice;
  /** Prompts des appels simples (versions fixées par ai.prompt_versions). */
  prompts: { translation: Prompt; transcription: Prompt };
  timeoutMs: number;
  fetch?: typeof fetch;
  now?: () => number;
}

export function createVertexAiProvider(options: VertexOptions): AiProvider {
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const accessToken = createTokenSource({ account: options.account, fetch: doFetch, now, timeoutMs: options.timeoutMs });
  const url = `${options.apiUrl}/projects/${encodeURIComponent(options.projectId)}/locations/${encodeURIComponent(options.location)}/publishers/google/models/${encodeURIComponent(options.model)}:generateContent`;

  const inline = (media: MediaInput) => ({ inlineData: { mimeType: media.contentType, data: Buffer.from(media.data).toString("base64") } });

  /** Un appel generateContent ; renvoie l'objet JSON produit (non vérifié) ou un échec, avec sa trace. */
  async function generate(prompt: Prompt, parts: object[], jsonSchema: Record<string, unknown>): Promise<AiResult<unknown>> {
    const started = now();
    let response: Response;
    try {
      response = await doFetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt.text }] },
          contents: [{ role: "user", parts }],
          generationConfig: { responseMimeType: "application/json", responseSchema: toVertexSchema(jsonSchema) },
        }),
        signal: AbortSignal.timeout(options.timeoutMs),
        cache: "no-store",
      });
    } catch {
      return { ok: false, reason: "unavailable", call: null };
    }
    if (!response.ok) return { ok: false, reason: "unavailable", call: null };
    const parsed = responseSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) return { ok: false, reason: "invalid_output", call: null };
    const usage = {
      inputTokens: parsed.data.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: parsed.data.usageMetadata?.candidatesTokenCount ?? 0,
      audioSeconds: 0,
    };
    const call: AiCall = {
      provider: "vertex",
      model: parsed.data.modelVersion ?? options.model,
      promptName: prompt.name,
      promptVersion: prompt.version,
      durationMs: now() - started,
      usage,
      cost: estimateCost(usage, options.price),
    };
    const [candidate] = parsed.data.candidates;
    const failure = (reason: AiFailure): AiResult<unknown> => ({ ok: false, reason, call });
    if (!candidate) return failure("refused");
    if (candidate.finishReason && REFUSED.test(candidate.finishReason)) return failure("refused");
    const text = candidate.content?.parts.map((part) => part.text ?? "").join("") ?? "";
    try {
      return { ok: true, value: JSON.parse(text) as unknown, call };
    } catch {
      return failure("invalid_output");
    }
  }

  /** Appel simple validé par un schéma interne (traduction, transcription). */
  async function simple<S extends z.ZodType>(prompt: Prompt, parts: object[], schema: S): Promise<AiResult<z.output<S>>> {
    const result = await generate(prompt, parts, z.toJSONSchema(schema) as Record<string, unknown>);
    if (!result.ok) return result;
    const parsed = schema.safeParse(result.value);
    return parsed.success ? { ok: true, value: parsed.data, call: result.call } : { ok: false, reason: "invalid_output", call: result.call };
  }

  return {
    name: "vertex",
    async transcribe({ audio, languageHint }) {
      const prompt = renderPrompt(options.prompts.transcription, { language_hint: languageHint ?? "unknown" });
      return simple(prompt, [inline(audio)], transcriptionSchema);
    },
    async translate({ text, targetLanguage }) {
      const prompt = renderPrompt(options.prompts.translation, { target_language: targetLanguage });
      return simple(prompt, [{ text }], translationSchema);
    },
    async generateStructured({ prompt, text, images = [], audio, jsonSchema }) {
      const parts: object[] = [...(text ? [{ text }] : []), ...images.map(inline), ...(audio ? [inline(audio)] : [])];
      return generate(prompt, parts, jsonSchema);
    },
  };
}
