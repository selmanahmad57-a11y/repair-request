import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { analyze, loadPrompt } from "@/lib/ai";
import { signJwt } from "@/lib/ai/adapters/google-auth";
import { createVertexAiProvider, toVertexSchema } from "@/lib/ai/adapters/vertex";
import { issueAnalysisSchema } from "@/lib/description/schema";
import { integrationEnvSchema } from "@/lib/env-schema";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const account = {
  clientEmail: "ia@projet-test.iam.gserviceaccount.com",
  privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  tokenUri: "https://oauth2.test/token",
};
const NOW = 1_797_241_925_000;

type Call = { url: string; init: RequestInit };
/** Faux réseau : le jeton OAuth, puis les réponses de generateContent dans l'ordre. */
function network(answers: { status: number; body: unknown }[]) {
  const calls: Call[] = [];
  const queue = [...answers];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    if (String(url) === account.tokenUri) {
      return Response.json({ access_token: "ya29.jeton", expires_in: 3600, token_type: "Bearer" });
    }
    const next = queue.shift() ?? { status: 500, body: {} };
    return Response.json(next.body, { status: next.status });
  }) as typeof fetch;
  return { fn, calls };
}

async function provider(fetchFn: typeof fetch) {
  return createVertexAiProvider({
    apiUrl: "https://aiplatform.eu.rep.googleapis.com/v1",
    projectId: "projet-test",
    location: "eu",
    model: "gemini-3.5-flash-lite",
    account,
    price: { currency: "USD", inputPerMillionTokens: 0.33, outputPerMillionTokens: 2.75, audioPerMinute: 0 },
    prompts: { translation: await loadPrompt("translation", 1), transcription: await loadPrompt("transcription", 1) },
    timeoutMs: 1000,
    fetch: fetchFn,
    now: () => NOW,
  });
}

const answer = (value: unknown, finishReason = "STOP") => ({
  status: 200,
  body: {
    candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(value) }] }, finishReason }],
    usageMetadata: { promptTokenCount: 7468, candidatesTokenCount: 600, totalTokenCount: 8068 },
    modelVersion: "gemini-3.5-flash-lite",
  },
});

describe("Vertex AI — authentification du compte de service", () => {
  it("JWT RS256 signé avec la clé du compte, valable une heure, pour la portée cloud-platform", () => {
    const jwt = signJwt(account, "https://www.googleapis.com/auth/cloud-platform", 1000);
    const [header, claims, signature] = jwt.split(".");
    expect(JSON.parse(Buffer.from(header!, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    expect(JSON.parse(Buffer.from(claims!, "base64url").toString())).toEqual({
      iss: account.clientEmail,
      scope: "https://www.googleapis.com/auth/cloud-platform",
      aud: account.tokenUri,
      iat: 1000,
      exp: 4600,
    });
    expect(createVerify("RSA-SHA256").update(`${header}.${claims}`).verify(publicKey, Buffer.from(signature!, "base64url"))).toBe(true);
  });
});

describe("Vertex AI — adaptateur Gemini (multirégion UE)", () => {
  it("schéma JSON → sous-ensemble Vertex : sans $schema ni additionalProperties, null → nullable", () => {
    type Node = { type?: string; properties: Record<string, Node>; items: Node };
    const converted = toVertexSchema(z.toJSONSchema(issueAnalysisSchema)) as Node;
    expect(JSON.stringify(converted)).not.toMatch(/\$schema|additionalProperties|"type":"null"|pattern/);
    expect(converted.properties.customerEstimate).toMatchObject({ type: "object", nullable: true });
    expect(converted.properties.proposals!.items.properties.confidence).toEqual({ type: "number", minimum: 0, maximum: 1 });
    expect(converted.properties.garageSheet!.properties.urgency).toEqual({ type: "string", enum: ["low", "medium", "high"] });
  });

  it("analyse structurée : URL UE, jeton, consigne système, sortie JSON validée, coût calculé", async () => {
    const value = {
      detectedLanguage: "ar",
      garageTranslation: "Les freins grincent.",
      proposals: [{ key: "symptom:brake_noise", confidence: 0.9 }],
      garageSheet: { symptoms: ["grincement"], context: [], probableParts: ["plaquettes"], urgency: "high" },
      customerEstimate: null,
    };
    const { fn, calls } = network([answer(value)]);
    const ai = await provider(fn);
    const prompt = { name: "issue-analysis", version: 1, text: "Consigne" };
    const result = await analyze(ai, { prompt, schema: issueAnalysisSchema, text: "الفرامل تصدر صوتًا" as never });
    expect(result).toMatchObject({ ok: true, value });
    expect(result.ok && result.call).toMatchObject({ provider: "vertex", model: "gemini-3.5-flash-lite", promptName: "issue-analysis", promptVersion: 1 });
    expect(result.ok && result.call.cost.amount).toBeCloseTo((7468 * 0.33 + 600 * 2.75) / 1_000_000, 10);
    expect(calls[0]!.url).toBe(account.tokenUri);
    expect(String(calls[0]!.init.body)).toContain("grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer");
    expect(calls[1]!.url).toBe(
      "https://aiplatform.eu.rep.googleapis.com/v1/projects/projet-test/locations/eu/publishers/google/models/gemini-3.5-flash-lite:generateContent",
    );
    expect((calls[1]!.init.headers as Record<string, string>).Authorization).toBe("Bearer ya29.jeton");
    const body = JSON.parse(String(calls[1]!.init.body));
    expect(body.systemInstruction).toEqual({ parts: [{ text: "Consigne" }] });
    expect(body.contents).toEqual([{ role: "user", parts: [{ text: "الفرامل تصدر صوتًا" }] }]);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(JSON.stringify(body.generationConfig.responseSchema)).not.toContain("$schema");
  });

  it("jeton réutilisé entre deux appels ; photos envoyées en données intégrées", async () => {
    const { fn, calls } = network([answer({ text: "Freins", sourceLanguage: "ar" }), answer({ x: 1 })]);
    const ai = await provider(fn);
    expect(await ai.translate({ text: "فرامل" as never, targetLanguage: "fr" })).toMatchObject({
      ok: true,
      value: { text: "Freins", sourceLanguage: "ar" },
      call: { promptName: "translation", promptVersion: 1 },
    });
    await ai.generateStructured({
      prompt: { name: "p", version: 1, text: "t" },
      images: [{ contentType: "image/jpeg", data: new Uint8Array([255, 216, 255]) }],
      jsonSchema: { type: "object" },
    });
    expect(calls.filter((c) => c.url === account.tokenUri)).toHaveLength(1);
    expect(JSON.parse(String(calls[2]!.init.body)).contents[0].parts).toEqual([{ inlineData: { mimeType: "image/jpeg", data: "/9j/" } }]);
  });

  it("refus pour sécurité, JSON illisible, limite de débit : échecs traités en mode dégradé", async () => {
    const prompt = { name: "issue-analysis", version: 1, text: "Consigne" };
    const refused = network([answer({}, "SAFETY")]);
    expect(await (await provider(refused.fn)).generateStructured({ prompt, jsonSchema: {} })).toMatchObject({ ok: false, reason: "refused" });
    const garbled = network([{ status: 200, body: { candidates: [{ content: { parts: [{ text: "pas du JSON" }] }, finishReason: "STOP" }] } }]);
    expect(await (await provider(garbled.fn)).generateStructured({ prompt, jsonSchema: {} })).toMatchObject({ ok: false, reason: "invalid_output" });
    const limited = network([{ status: 429, body: { error: { code: 429, status: "RESOURCE_EXHAUSTED" } } }]);
    expect(await (await provider(limited.fn)).generateStructured({ prompt, jsonSchema: {} })).toEqual({ ok: false, reason: "unavailable", call: null });
    const translation = network([{ status: 503, body: {} }]);
    expect(await (await provider(translation.fn)).translate({ text: "x" as never, targetLanguage: "fr" })).toMatchObject({ ok: false });
  });
});

describe("Vertex AI — variables d'environnement", () => {
  const base = {
    APP_BASE_URL: "https://exemple.fr",
    COMPANY_REGISTRY_FR_URL: "https://recherche-entreprises.api.gouv.fr",
    COMPANY_REGISTRY_USER_AGENT: "service",
    GEOCODER_FR_URL: "https://data.geopf.fr/geocodage",
    GEOCODER_USER_AGENT: "service",
    NOTIFY_EMAIL_ADAPTER: "console",
    NOTIFY_SMS_ADAPTER: "console",
    NOTIFY_WHATSAPP_ADAPTER: "console",
  };
  const key = Buffer.from(
    JSON.stringify({ type: "service_account", client_email: account.clientEmail, private_key: account.privateKey, token_uri: account.tokenUri }),
  ).toString("base64");

  it("AI_ADAPTER obligatoire ; « fake » sans autre variable", () => {
    expect(integrationEnvSchema.safeParse(base).success).toBe(false);
    expect(integrationEnvSchema.safeParse({ ...base, AI_ADAPTER: "fake" }).success).toBe(true);
  });

  it("« vertex » : projet, emplacement, modèle et clé du compte de service (JSON en base64) obligatoires", () => {
    const vertex = {
      ...base,
      AI_ADAPTER: "vertex",
      VERTEX_API_URL: "https://aiplatform.eu.rep.googleapis.com/v1",
      VERTEX_PROJECT_ID: "projet-test",
      VERTEX_LOCATION: "eu",
      VERTEX_MODEL: "gemini-3.5-flash-lite",
      VERTEX_SERVICE_ACCOUNT_KEY: key,
    };
    expect(integrationEnvSchema.parse(vertex).VERTEX_SERVICE_ACCOUNT_KEY).toEqual(account);
    expect(integrationEnvSchema.safeParse({ ...vertex, VERTEX_SERVICE_ACCOUNT_KEY: Buffer.from("{}").toString("base64") }).success).toBe(false);
    expect(integrationEnvSchema.safeParse({ ...vertex, VERTEX_MODEL: "" }).success).toBe(false);
  });
});
