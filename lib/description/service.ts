import { configuredPrompt, getAiProvider } from "@/lib/ai/provider";
import { filterCatalog } from "@/lib/catalog/applicability";
import { loadCatalog } from "@/lib/catalog/repository";
import { getConfig } from "@/lib/config";
import { analyzeDescription } from "./analyze";
import { catalogEntries } from "./catalog-context";
import { saveDescriptionAnalysis } from "./repository";
import type { Energy } from "@/lib/vehicles/selection";

export interface DescriptionRequest {
  id: string;
  countryCode: string;
  energy: Energy;
  /** Véhicule en clair, sans donnée personnelle (marque, modèle, génération, énergie). */
  vehicle: string;
}

/**
 * F3 — analyse une description libre et l'enregistre. Langue du garage : langue par défaut du pays (la fiche garage
 * est en français en France) ; catalogue proposé à l'IA dans cette langue, filtré selon l'énergie du véhicule.
 */
export async function describeIssue(request: DescriptionRequest, text: string, customerLanguage: string): Promise<number> {
  const config = getConfig();
  const country = await config.getCountry(request.countryCode);
  const garageLanguage = country.defaultLanguage;
  const [catalog, prompt, provider, maxProposals, minConfidence] = await Promise.all([
    loadCatalog(garageLanguage),
    configuredPrompt("issue-analysis"),
    getAiProvider(),
    config.getSetting("ai.max_proposals"),
    config.getSetting("ai.min_confidence"),
  ]);
  const analysis = await analyzeDescription(
    {
      text,
      vehicle: request.vehicle,
      customerLanguage,
      garageLanguage,
      currency: country.currency,
      platePattern: country.platePattern,
    },
    { provider, prompt, entries: catalogEntries(filterCatalog(catalog, request.energy)), maxProposals, minConfidence },
  );
  return saveDescriptionAnalysis(request.id, analysis, provider.name, country.currency);
}
