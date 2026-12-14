import { and, count, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { requestAiAnalyses } from "@/lib/db/schema";
import type { DescriptionAnalysis, DescriptionStatus, Proposal } from "./analyze";
import type { CustomerEstimate, GarageSheet } from "./schema";

/** Enregistre une analyse : consommation et coût additionnés sur tous les appels (analyse, puis traduction de secours). */
export async function saveDescriptionAnalysis(requestId: string, analysis: DescriptionAnalysis, providerName: string, currency: string) {
  const [first] = analysis.calls;
  const sum = (pick: (call: (typeof analysis.calls)[number]) => number) => analysis.calls.reduce((total, call) => total + pick(call), 0);
  const [row] = await getDb()
    .insert(requestAiAnalyses)
    .values({
      requestId,
      status: analysis.status,
      description: analysis.description,
      detectedLanguage: analysis.detectedLanguage,
      garageLanguage: analysis.garageLanguage,
      garageTranslation: analysis.garageTranslation,
      proposals: analysis.proposals,
      garageSheet: analysis.garageSheet,
      customerEstimate: analysis.customerEstimate,
      currency,
      failureReason: analysis.failure,
      provider: first?.provider ?? providerName,
      model: first?.model ?? providerName,
      promptName: first?.promptName ?? null,
      promptVersion: first?.promptVersion ?? null,
      inputTokens: sum((call) => call.usage.inputTokens),
      outputTokens: sum((call) => call.usage.outputTokens),
      cost: String(sum((call) => call.cost.amount)),
      costCurrency: first?.cost.currency ?? currency,
      durationMs: sum((call) => call.durationMs),
    })
    .returning({ id: requestAiAnalyses.id });
  return row!.id;
}

export async function countDescriptionAnalyses(requestId: string): Promise<number> {
  const [row] = await getDb().select({ n: count() }).from(requestAiAnalyses).where(eq(requestAiAnalyses.requestId, requestId));
  return row?.n ?? 0;
}

export interface StoredAnalysis {
  id: number;
  status: DescriptionStatus;
  description: string;
  detectedLanguage: string | null;
  garageLanguage: string;
  garageTranslation: string | null;
  proposals: Proposal[];
  garageSheet: GarageSheet | null;
  customerEstimate: CustomerEstimate | null;
  currency: string;
  confirmedKeys: string[] | null;
}

/** Dernière analyse d'une demande, ou null. */
export async function latestDescriptionAnalysis(requestId: string): Promise<StoredAnalysis | null> {
  const [row] = await getDb()
    .select({
      id: requestAiAnalyses.id,
      status: requestAiAnalyses.status,
      description: requestAiAnalyses.description,
      detectedLanguage: requestAiAnalyses.detectedLanguage,
      garageLanguage: requestAiAnalyses.garageLanguage,
      garageTranslation: requestAiAnalyses.garageTranslation,
      proposals: requestAiAnalyses.proposals,
      garageSheet: requestAiAnalyses.garageSheet,
      customerEstimate: requestAiAnalyses.customerEstimate,
      currency: requestAiAnalyses.currency,
      confirmedKeys: requestAiAnalyses.confirmedKeys,
    })
    .from(requestAiAnalyses)
    .where(eq(requestAiAnalyses.requestId, requestId))
    .orderBy(desc(requestAiAnalyses.createdAt), desc(requestAiAnalyses.id))
    .limit(1);
  if (!row) return null;
  return {
    ...row,
    proposals: row.proposals as Proposal[],
    garageSheet: row.garageSheet as GarageSheet | null,
    customerEstimate: row.customerEstimate as CustomerEstimate | null,
    confirmedKeys: row.confirmedKeys as string[] | null,
  };
}

/** Clés retenues par l'automobiliste : seulement parmi les propositions de cette analyse (liste vide permise). */
export async function confirmDescriptionAnalysis(requestId: string, analysisId: number, keys: string[]): Promise<boolean> {
  const analysis = await latestDescriptionAnalysis(requestId);
  if (!analysis || analysis.id !== analysisId) return false;
  const allowed = new Set(analysis.proposals.map((p) => p.key));
  const confirmed = [...new Set(keys)].filter((key) => allowed.has(key));
  const updated = await getDb()
    .update(requestAiAnalyses)
    .set({ confirmedKeys: confirmed, confirmedAt: sql`now()` })
    .where(and(eq(requestAiAnalyses.id, analysisId), eq(requestAiAnalyses.requestId, requestId)))
    .returning({ id: requestAiAnalyses.id });
  return updated.length > 0;
}
