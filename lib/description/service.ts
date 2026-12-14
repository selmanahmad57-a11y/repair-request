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
  return Promise.all(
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
}

/**
 * F3 — analyse une description libre (texte, message vocal, photos) et l'enregistre. Langue du garage : langue par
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
  const analysis = await analyzeDescription(
    {
      text: input.text,
      voice: input.media.voice ? { contentType: input.media.voice.contentType, data: input.media.voice.data } : null,
      photos: input.media.photos.map((photo) => ({ contentType: photo.contentType, data: photo.data })),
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
