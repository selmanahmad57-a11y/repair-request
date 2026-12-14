/**
 * Interface IA (cahier des charges §8). Tout appel à un fournisseur passe par un adaptateur qui implémente
 * AiProvider ; aucun appel direct à un fournisseur ailleurs dans le code.
 */

/**
 * Texte libre débarrassé des données personnelles (e-mail, téléphone, plaque) par redactForAi : seul type de texte
 * accepté par l'IA (règle « jamais de nom, téléphone, e-mail ou plaque envoyé à un fournisseur IA »).
 */
export type RedactedText = string & { readonly __brand: "RedactedText" };

/** Fichier envoyé à l'IA (photo, message vocal), déjà vérifié (type détecté sur le contenu, taille). */
export interface MediaInput {
  contentType: string;
  data: Uint8Array;
}

/** Prompt versionné, chargé depuis /prompts (voir prompts.ts). */
export interface Prompt {
  name: string;
  version: number;
  text: string;
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  /** Durée d'audio facturée à la minute (transcription), en secondes. */
  audioSeconds: number;
}

/** Trace d'un appel, enregistrée avec chaque analyse : fournisseur, modèle, version du prompt, coût, durée. */
export interface AiCall {
  provider: string;
  model: string;
  promptName: string | null;
  promptVersion: number | null;
  durationMs: number;
  usage: AiUsage;
  cost: { amount: number; currency: string };
}

/**
 * Échec d'un appel, toujours traité par le mode dégradé (description originale, sans analyse) :
 * - unavailable : fournisseur injoignable, délai dépassé, quota ;
 * - invalid_output : réponse qui ne respecte pas le schéma attendu ;
 * - refused : le fournisseur a refusé de répondre (filtre de contenu).
 */
export type AiFailure = "unavailable" | "invalid_output" | "refused";

export type AiResult<T> = { ok: true; value: T; call: AiCall } | { ok: false; reason: AiFailure; call: AiCall | null };

export interface Transcription {
  text: string;
  /** Langue détectée (code ISO 639-1), si le fournisseur la donne. */
  language: string | null;
}

export interface Translation {
  text: string;
  sourceLanguage: string | null;
}

/** Adaptateur d'un fournisseur. Les sorties structurées sont validées par lib/ai (analyze), pas par l'adaptateur. */
export interface AiProvider {
  readonly name: string;
  transcribe(input: { audio: MediaInput; languageHint?: string }): Promise<AiResult<Transcription>>;
  translate(input: { text: RedactedText; targetLanguage: string; sourceLanguage?: string }): Promise<AiResult<Translation>>;
  /**
   * Sortie structurée : le fournisseur reçoit le prompt, le texte, les photos et le message vocal facultatifs, et le
   * schéma JSON attendu ; il renvoie un objet JSON non vérifié (`unknown`).
   */
  generateStructured(input: {
    prompt: Prompt;
    text?: RedactedText;
    images?: MediaInput[];
    audio?: MediaInput;
    jsonSchema: Record<string, unknown>;
  }): Promise<AiResult<unknown>>;
}

/** Prix d'un modèle (fourni par la configuration, jamais en dur), pour calculer le coût d'un appel. */
export interface ModelPrice {
  currency: string;
  inputPerMillionTokens: number;
  outputPerMillionTokens: number;
  audioPerMinute: number;
}
