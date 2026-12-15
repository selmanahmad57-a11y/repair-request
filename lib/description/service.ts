import { randomUUID } from "node:crypto";
import { configuredPrompt, getAiProvider } from "@/lib/ai/provider";
import { filterCatalog } from "@/lib/catalog/applicability";
import { loadCatalog } from "@/lib/catalog/repository";
import { getConfig } from "@/lib/config";
import { mediaKey } from "@/lib/storage";
import { getStorage } from "@/lib/storage/provider";
import { analyzeDescription } from "./analyze";
import { catalogEntries } from "./catalog-context";
import type { PreparedMedia } from "./media";
import { saveDescriptionAnalysis, saveRequestMedia, type MediaRecord } from "./repository";
import type { Energy } from "@/lib/vehicles/selection";

export interface DescriptionRequest {
  id: string;
  countryCode: string;
  energy: Energy;
  /** Véhicule en clair, sans donnée personnelle (marque, modèle, génération, énergie). */
  vehicle: string;
}

/** Écrit les fichiers dans le stockage objet (clés sans donnée personnelle) ; photos déjà nettoyées. */
async function storeMedia(requestId: string, media: PreparedMedia): Promise<MediaRecord[]> {
  const files = [
    ...media.photos.map((photo, position) => ({ kind: "photo" as const, position, ...photo })),
    ...(media.voice ? [{ kind: "audio" as const, position: 0, ...media.voice, width: null, height: null }] : []),
  ];
  const storage = await getStorage();
  const settled = await Promise.allSettled(
    files.map(async ({ data, ...file }) => {
      const id = randomUUID();
      const record: MediaRecord = {
        id,
        kind: file.kind,
        position: file.position,
        storageKey: mediaKey(requestId, file.kind, id),
        contentType: file.contentType,
        byteSize: data.byteLength,
        width: file.width,
        height: file.height,
      };
      await storage.put(record.storageKey, data, record.contentType);
      return record;
    }),
  );
  // Une écriture refusée : les fichiers déjà écrits sont supprimés (aucune ligne ne les référencerait).
  const failure = settled.find((result) => result.status === "rejected");
  if (failure) {
    const written = settled.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    await Promise.all(written.map((record) => storage.delete(record.storageKey).catch(() => undefined)));
    throw failure.reason;
  }
  return settled.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
}

/**
 * F3 — analyse une description libre (texte, message vocal) et l'enregistre ; les photos sont seulement stockées pour
 * le garage, jamais envoyées à l'IA (cahier des charges §12). Langue du garage : langue par
 * défaut du pays (la fiche garage est en français en France) ; catalogue proposé à l'IA dans cette langue, filtré
 * selon l'énergie du véhicule. Les fichiers sont stockés avant l'appel à l'IA (un échec du stockage n'entraîne aucun
 * appel ni aucune analyse).
 */
export async function describeIssue(
  request: DescriptionRequest,
  input: { text: string; media: PreparedMedia },
  customerLanguage: string,
): Promise<number> {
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
  const stored = await storeMedia(request.id, input.media);
  try {
    return await analyzeAndSave(request, input, customerLanguage, stored, { provider, prompt, catalog, maxProposals, minConfidence, garageLanguage, country });
  } catch (error) {
    // Fichiers écrits mais jamais référencés en base : la purge ne les retrouverait pas, ils sont supprimés aussitôt.
    const storage = await getStorage();
    await Promise.all(stored.map((record) => storage.delete(record.storageKey).catch(() => undefined)));
    throw error;
  }
}

async function analyzeAndSave(
  request: DescriptionRequest,
  input: { text: string; media: PreparedMedia },
  customerLanguage: string,
  stored: MediaRecord[],
  context: {
    provider: Awaited<ReturnType<typeof getAiProvider>>;
    prompt: Parameters<typeof analyzeDescription>[1]["prompt"];
    catalog: Parameters<typeof filterCatalog>[0];
    maxProposals: number;
    minConfidence: number;
    garageLanguage: string;
    country: { currency: string; platePattern: string };
  },
): Promise<number> {
  const { provider, prompt, catalog, maxProposals, minConfidence, garageLanguage, country } = context;
  const analysis = await analyzeDescription(
    {
      text: input.text,
      voice: input.media.voice ? { contentType: input.media.voice.contentType, data: input.media.voice.data } : null,
      vehicle: request.vehicle,
      customerLanguage,
      garageLanguage,
      currency: country.currency,
      platePattern: country.platePattern,
    },
    { provider, prompt, entries: catalogEntries(filterCatalog(catalog, request.energy)), maxProposals, minConfidence },
  );
  const analysisId = await saveDescriptionAnalysis(request.id, analysis, provider.name, country.currency);
  await saveRequestMedia(request.id, analysisId, stored);
  return analysisId;
}
