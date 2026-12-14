import { parseCatalogPromptLines } from "@/lib/description/catalog-context";
import { normalizeText } from "@/lib/text/normalize";
import type { AiCall, AiProvider, Prompt } from "../types";

/**
 * Adaptateur IA factice du serveur de développement et des tests e2e (AI_ADAPTER=fake) : aucun appel réseau.
 * - Analyse : propose les entrées du catalogue (lues dans le prompt) dont des mots du libellé figurent dans la
 *   description ; confiance croissante avec le nombre de mots communs. Aucun mot commun → aucune proposition.
 * - Traduction : « [langue] texte ». Langue détectée : « ar » si le texte contient de l'arabe, sinon « fr ».
 * - Transcription : texte fixe (avec un numéro de téléphone, pour vérifier le nettoyage de la transcription).
 * - Photos : comptées dans le contexte de la fiche garage.
 * - Scénarios des tests : « [ia-indisponible] » → indisponible ; « [ia-invalide] » → réponse hors schéma ; un fichier
 *   audio qui contient « [ia-indisponible] » → transcription indisponible.
 */
export const FAKE_TRANSCRIPT = "Message vocal : bruit au freinage, la pédale de frein est molle. Rappelez-moi au 06 12 34 56 78.";
const UNAVAILABLE = "[ia-indisponible]";
// hardcode-ok: valeurs factices (confiance de départ, pas par mot commun, plafond), sans signification métier
const BASE_CONFIDENCE = 0.4;
// hardcode-ok: valeur factice
const STEP = 0.25;
// hardcode-ok: valeur factice
const MAX_CONFIDENCE = 0.95;
// hardcode-ok: longueur minimale d'un mot comparé (évite « de », « la »…)
const MIN_WORD_LENGTH = 4;
// hardcode-ok: fourchette de prix factice
const FAKE_PRICE = { min: 80, max: 250 };

const ARABIC = /\p{Script=Arabic}/u;

function detectLanguage(text: string): string {
  return ARABIC.test(text) ? "ar" : "fr";
}

function words(text: string): Set<string> {
  return new Set(normalizeText(text).split(" ").filter((word) => word.length >= MIN_WORD_LENGTH));
}

function call(prompt?: Prompt): AiCall {
  return {
    provider: "fake",
    model: "fake",
    promptName: prompt?.name ?? null,
    promptVersion: prompt?.version ?? null,
    durationMs: 0,
    usage: { inputTokens: 0, outputTokens: 0, audioSeconds: 0 },
    // hardcode-ok: adaptateur factice, coût toujours nul
    cost: { amount: 0, currency: "USD" },
  };
}

export function createDevFakeAiProvider(): AiProvider {
  return {
    name: "fake",
    async transcribe({ audio }) {
      if (Buffer.from(audio.data).toString("latin1").includes(UNAVAILABLE)) return { ok: false, reason: "unavailable", call: null };
      return { ok: true, value: { text: FAKE_TRANSCRIPT, language: "fr" }, call: call() };
    },
    async translate({ text, targetLanguage }) {
      if (text.includes(UNAVAILABLE)) return { ok: false, reason: "unavailable", call: null };
      return { ok: true, value: { text: `[${targetLanguage}] ${text}`, sourceLanguage: detectLanguage(text) }, call: call() };
    },
    async generateStructured({ prompt, text = "", images = [] }) {
      if (text.includes(UNAVAILABLE)) return { ok: false, reason: "unavailable", call: null };
      if (text.includes("[ia-invalide]")) return { ok: true, value: { proposals: "invalide" }, call: call(prompt) };
      const described = words(text);
      const proposals = parseCatalogPromptLines(prompt.text)
        .map(({ key, label }) => ({ key, label, common: [...words(label)].filter((word) => described.has(word)).length }))
        .filter((entry) => entry.common > 0)
        .sort((a, b) => b.common - a.common)
        .map((entry) => ({ key: entry.key, confidence: Math.min(MAX_CONFIDENCE, BASE_CONFIDENCE + STEP * entry.common), label: entry.label }));
      const found = proposals.length > 0;
      return {
        ok: true,
        value: {
          detectedLanguage: detectLanguage(text),
          garageTranslation: `[fr] ${text}`,
          proposals: proposals.map(({ key, confidence }) => ({ key, confidence })),
          garageSheet: {
            symptoms: [text],
            context: images.length > 0 ? [`Photos : ${images.length}`] : [],
            probableParts: proposals.slice(0, 1).map((p) => p.label),
            urgency: "medium",
          },
          customerEstimate: found
            ? { probableCause: `Estimation factice : ${proposals[0]!.label}`, priceMin: FAKE_PRICE.min, priceMax: FAKE_PRICE.max }
            : null,
        },
        call: call(prompt),
      };
    },
  };
}
