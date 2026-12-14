import { analyze, redactForAi, renderPrompt } from "@/lib/ai";
import type { AiCall, AiFailure, AiProvider, MediaInput, Prompt, RedactedText } from "@/lib/ai";
import { catalogPromptLines, type CatalogEntry } from "./catalog-context";
import { issueAnalysisSchema, type CustomerEstimate, type GarageSheet } from "./schema";

/**
 * F3 — Analyse d'une description libre : texte et message vocal (combinables).
 * 1. Le texte est TOUJOURS nettoyé (e-mails, téléphones, plaques) avant l'envoi à l'IA ; c'est ce texte nettoyé qui
 *    est conservé et transmis au garage (la plaque n'est jamais stockée en clair, §3 des règles).
 *    Le message vocal est d'abord transcrit (le prompt de transcription remplace aussi les données personnelles), puis
 *    la transcription est nettoyée de la même façon avant l'analyse.
 *    Les photos ne passent JAMAIS par ici : elles ne sont jamais envoyées à l'IA (une plaque pourrait y figurer,
 *    cahier des charges §12), seulement stockées pour le garage. Cette fonction n'a donc aucun paramètre photo.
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
  /** Transcription nettoyée du message vocal ; null sans message vocal ou si la transcription a échoué. */
  transcript: RedactedText | null;
  transcriptFailure: AiFailure | null;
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
  /** Texte saisi (éventuellement vide si un message vocal ou des photos sont joints). */
  text: string;
  voice?: MediaInput | null;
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

/** Marqueur technique (lu par le prompt) entre le texte saisi et la transcription du message vocal. */
export const VOICE_MARKER = "Voice message:";

/** Texte envoyé à l'IA : texte saisi puis transcription, tous deux nettoyés ; undefined si les deux sont vides. */
export function combinedText(description: RedactedText, transcript: RedactedText | null): RedactedText | undefined {
  const parts = [description, transcript ? `${VOICE_MARKER}\n${transcript}` : ""].filter((part) => part.length > 0);
  return parts.length > 0 ? (parts.join("\n\n") as RedactedText) : undefined;
}

export async function analyzeDescription(input: DescriptionInput, deps: DescriptionDeps): Promise<DescriptionAnalysis> {
  const description = redactForAi(input.text.trim(), input.platePattern);
  const calls: AiCall[] = [];
  let transcript: RedactedText | null = null;
  let transcriptFailure: AiFailure | null = null;
  if (input.voice) {
    const result = await deps.provider.transcribe({ audio: input.voice, languageHint: input.customerLanguage });
    if (result.call) calls.push(result.call);
    if (result.ok) transcript = redactForAi(result.value.text.trim(), input.platePattern);
    else transcriptFailure = result.reason;
  }
  const text = combinedText(description, transcript);
  const common = { description, transcript, transcriptFailure, garageLanguage: input.garageLanguage };
  const empty = { detectedLanguage: null, garageTranslation: null, proposals: [], garageSheet: null, customerEstimate: null };
  // Rien à analyser (transcription en échec, sans texte) : aucun appel à l'IA ; le message vocal part au garage.
  if (!text) return { status: transcriptFailure ? "degraded" : "to_clarify", ...common, ...empty, failure: transcriptFailure, calls };
  const prompt = renderPrompt(deps.prompt, {
    vehicle: input.vehicle,
    garage_language: input.garageLanguage,
    customer_language: input.customerLanguage,
    currency: input.currency,
    max_proposals: String(deps.maxProposals),
    catalog: catalogPromptLines(deps.entries),
  });
  // Jamais de photo ni de fichier audio ici : texte nettoyé seulement.
  const result = await analyze(deps.provider, { prompt, schema: issueAnalysisSchema, text });
  if (result.call) calls.push(result.call);

  if (result.ok) {
    const known = new Set(deps.entries.map((entry) => entry.key));
    const proposals = selectProposals(result.value.proposals, known, deps.minConfidence, deps.maxProposals);
    return {
      status: proposals.length > 0 ? "analyzed" : "to_clarify",
      ...common,
      detectedLanguage: result.value.detectedLanguage,
      garageTranslation: result.value.garageTranslation,
      proposals,
      garageSheet: result.value.garageSheet,
      customerEstimate: result.value.customerEstimate,
      failure: null,
      calls,
    };
  }

  // Mode dégradé : description originale (nettoyée) + traduction simple si l'IA la fournit.
  const translation = await deps.provider.translate({ text, targetLanguage: input.garageLanguage });
  if (translation.call) calls.push(translation.call);
  return {
    status: "degraded",
    ...common,
    detectedLanguage: translation.ok ? translation.value.sourceLanguage : null,
    garageTranslation: translation.ok ? translation.value.text : null,
    proposals: [],
    garageSheet: null,
    customerEstimate: null,
    failure: result.reason,
    calls,
  };
}
