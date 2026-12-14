import { getConfig } from "@/lib/config";
import { getIntegrationEnv } from "@/lib/env";
import { createDevFakeAiProvider } from "./adapters/dev-fake";
import { createVertexAiProvider } from "./adapters/vertex";
import { loadPrompt } from "./prompts";
import type { AiProvider, Prompt } from "./types";

/** Prompt dans la version fixée par le paramètre ai.prompt_versions (jamais « la plus récente » en production). */
export async function configuredPrompt(name: string): Promise<Prompt> {
  const versions = await getConfig().getSetting("ai.prompt_versions");
  const version = versions[name];
  if (version === undefined) throw new Error(`version du prompt ${name} absente de ai.prompt_versions`);
  return loadPrompt(name, version);
}

/** Valeur obligatoire avec l'adaptateur choisi (déjà vérifiée par integrationEnvSchema). */
function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("configuration de l'IA incomplète");
  return value;
}

/** Fournisseur choisi par AI_ADAPTER : « fake » (développement, tests) ou « vertex » (Gemini, multirégion UE). */
export async function getAiProvider(): Promise<AiProvider> {
  const env = getIntegrationEnv();
  switch (env.AI_ADAPTER) {
    case "fake":
      return createDevFakeAiProvider();
    case "vertex": {
      const config = getConfig();
      const model = required(env.VERTEX_MODEL);
      const [prices, timeoutMs, translation, transcription] = await Promise.all([
        config.getSetting("ai.model_prices"),
        config.getSetting("ai.timeout_ms"),
        configuredPrompt("translation"),
        configuredPrompt("transcription"),
      ]);
      const price = prices[model];
      if (!price) throw new Error(`prix du modèle ${model} absent de ai.model_prices`);
      return createVertexAiProvider({
        apiUrl: required(env.VERTEX_API_URL),
        projectId: required(env.VERTEX_PROJECT_ID),
        location: required(env.VERTEX_LOCATION),
        model,
        account: required(env.VERTEX_SERVICE_ACCOUNT_KEY),
        price,
        prompts: { translation, transcription },
        timeoutMs,
      });
    }
  }
}
