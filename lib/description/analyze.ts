import { analyze, redactForAi, renderPrompt } from "@/lib/ai";
import type { AiCall, AiFailure, AiProvider, Prompt, RedactedText } from "@/lib/ai";
import { catalogPromptLines, type CatalogEntry } from "./catalog-context";
import { issueAnalysisSchema, type CustomerEstimate, type GarageSheet } from "./schema";

/**
 * F3 — Analyse d'une description libre (texte).
 * 1. Le texte est TOUJOURS nettoyé (e-mails, téléphones, plaques) avant l'envoi à l'IA ; c'est ce texte nettoyé qui
 *    est conservé et transmis au garage (la plaque n'est jamais stockée en clair, §3 des règles).
 * 2. L'IA propose des entrées du catalogue avec un score de confiance, une fiche garage dans la langue du garage et une
 *    estimation indicative pour l'automobiliste. La réponse est validée par Zod.
 * 3. Statuts :
 *    - analyzed : au moins une proposition au-dessus de la confiance minimale ;
 *    - to_clarify : réponse valide mais aucune proposition assez sûre → la demande part « à préciser » ;
 *    - degraded : IA indisponible, réponse invalide ou refusée → description originale + traduction simple si possible.
 */
export type DescriptionStatus = "analyzed" | "to_clarify" | "degraded";

export interface Proposal {
  key: string;
  confidence: number;
}

export interface DescriptionAnalysis {
  status: DescriptionStatus;
  description: RedactedText;
  detectedLanguage: string | null;
  garageLanguage: string;
  garageTranslation: string | null;
  proposals: Proposal[];
  garageSheet: GarageSheet | null;
  customerEstimate: CustomerEstimate | null;
  failure: AiFailure | null;
  calls: AiCall[];
}

export interface DescriptionInput {
  text: string;
  vehicle: string;
  customerLanguage: string;
  garageLanguage: string;
  currency: string;
  platePattern: string;
}

export interface DescriptionDeps {
  provider: AiProvider;
  prompt: Prompt;
  entries: CatalogEntry[];
  maxProposals: number;
  minConfidence: number;
}

/** Propositions retenues : clés connues, sans doublon, au-dessus du seuil, de la plus à la moins sûre. */
export function selectProposals(raw: Proposal[], known: ReadonlySet<string>, minConfidence: number, max: number): Proposal[] {
  const best = new Map<string, number>();
  for (const { key, confidence } of raw) {
    if (known.has(key) && confidence >= minConfidence) best.set(key, Math.max(confidence, best.get(key) ?? 0));
  }
  return [...best]
    .map(([key, confidence]) => ({ key, confidence }))
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, max);
}

export async function analyzeDescription(input: DescriptionInput, deps: DescriptionDeps): Promise<DescriptionAnalysis> {
  const description = redactForAi(input.text.trim(), input.platePattern);
  const prompt = renderPrompt(deps.prompt, {
    vehicle: input.vehicle,
    garage_language: input.garageLanguage,
    customer_language: input.customerLanguage,
    currency: input.currency,
    max_proposals: String(deps.maxProposals),
    catalog: catalogPromptLines(deps.entries),
  });
  const result = await analyze(deps.provider, { prompt, schema: issueAnalysisSchema, text: description });

  if (result.ok) {
    const known = new Set(deps.entries.map((entry) => entry.key));
    const proposals = selectProposals(result.value.proposals, known, deps.minConfidence, deps.maxProposals);
    return {
      status: proposals.length > 0 ? "analyzed" : "to_clarify",
      description,
      detectedLanguage: result.value.detectedLanguage,
      garageLanguage: input.garageLanguage,
      garageTranslation: result.value.garageTranslation,
      proposals,
      garageSheet: result.value.garageSheet,
      customerEstimate: result.value.customerEstimate,
      failure: null,
      calls: [result.call],
    };
  }

  // Mode dégradé : description originale (nettoyée) + traduction simple si l'IA la fournit.
  const translation = await deps.provider.translate({ text: description, targetLanguage: input.garageLanguage });
  return {
    status: "degraded",
    description,
    detectedLanguage: translation.ok ? translation.value.sourceLanguage : null,
    garageLanguage: input.garageLanguage,
    garageTranslation: translation.ok ? translation.value.text : null,
    proposals: [],
    garageSheet: null,
    customerEstimate: null,
    failure: result.reason,
    calls: [result.call, translation.call].filter((call): call is AiCall => call !== null),
  };
}
