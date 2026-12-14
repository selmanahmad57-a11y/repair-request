"use server";

import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getConfig } from "@/lib/config";
import { mediaLimits, prepareMedia } from "@/lib/description/media";
import { confirmDescriptionAnalysis, countDescriptionAnalyses } from "@/lib/description/repository";
import { describeIssue } from "@/lib/description/service";
import { getServerEnv } from "@/lib/env";
import { clientIp } from "@/lib/http/client-ip";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getRequestSummaryByToken } from "@/lib/requests/repository";
import { isAcceptableToken } from "@/lib/requests/token";
import type { UploadError } from "@/lib/media/uploads";

export interface DescribeState {
  error?: "tooShort" | "tooLong" | "rateLimited" | "limitReached" | "notFound" | UploadError;
  retryMinutes?: number;
  /** Texte saisi, réaffiché après une erreur (jamais journalisé). */
  description?: string;
  /** Numéro de l'envoi (recrée les champs de fichier vidés par la réinitialisation du formulaire). */
  attempt?: number;
}

async function requestFrom(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  if (!isAcceptableToken(token)) return null;
  const request = await getRequestSummaryByToken(token);
  return request ? { token, request } : null;
}

/** Fichiers choisis dans un champ (un champ sans fichier envoie un fichier vide, ignoré). */
function filesOf(formData: FormData, name: string): File[] {
  return formData.getAll(name).filter((value): value is File => value instanceof File && value.size > 0);
}

/**
 * F3 — description libre (texte, message vocal, photos) : contrôles, plafonds, nettoyage des photos, analyse IA du
 * texte et de la transcription (ou mode dégradé), puis retour à la page. Le texte est facultatif si un message vocal est
 * joint ; des photos seules ne suffisent pas (elles ne sont jamais envoyées à l'IA, seulement au garage).
 */
export async function describeIssueAction(previous: DescribeState, formData: FormData): Promise<DescribeState> {
  const state = await checkAndDescribe(formData);
  return { ...state, attempt: (previous.attempt ?? 0) + 1 };
}

async function checkAndDescribe(formData: FormData): Promise<DescribeState> {
  const description = String(formData.get("description") ?? "");
  const found = await requestFrom(formData);
  if (!found) return { error: "notFound" };
  const config = getConfig();
  const [minLength, maxLength, maxAnalyses, limit, windowMinutes, limits] = await Promise.all([
    config.getSetting("ai.description_min_length"),
    config.getSetting("ai.description_max_length"),
    config.getSetting("ai.max_analyses_per_request"),
    config.getSetting("ai.analysis_limit_per_ip"),
    config.getSetting("ai.analysis_limit_window_minutes"),
    mediaLimits(),
  ]);
  const photoFiles = filesOf(formData, "photos");
  const [voiceFile] = filesOf(formData, "voice");
  // Contrôles de nombre et de taille avant toute lecture du contenu.
  if (photoFiles.length > limits.photosMax) return { error: "photosTooMany", description };
  if (photoFiles.some((file) => file.size > limits.photoMaxBytes)) return { error: "photoTooLarge", description };
  if (voiceFile && voiceFile.size > limits.voiceMaxBytes) return { error: "voiceTooLarge", description };
  const length = description.trim().length;
  if (length > maxLength) return { error: "tooLong", description };
  if (voiceFile === undefined && length < minLength) return { error: "tooShort", description };
  if ((await countDescriptionAnalyses(found.request.id)) >= maxAnalyses) return { error: "limitReached", description };
  const allowed = await consumeRateLimit(
    { action: "ai.analysis", limit, windowMinutes },
    clientIp(await headers(), getServerEnv().CLIENT_IP_HEADER),
  );
  if (!allowed) return { error: "rateLimited", retryMinutes: windowMinutes, description };

  const prepared = await prepareMedia(
    {
      photos: await Promise.all(photoFiles.map(async (file) => new Uint8Array(await file.arrayBuffer()))),
      voice: voiceFile ? new Uint8Array(await voiceFile.arrayBuffer()) : null,
    },
    limits,
  );
  if (!prepared.ok) return { error: prepared.error, description };

  const locale = await getLocale();
  const { request } = found;
  const vehicle = [request.makeName, request.modelName, request.generationName, request.energy]
    .filter((part): part is string => Boolean(part))
    .join(" ");
  await describeIssue(
    { id: request.id, countryCode: request.countryCode, energy: request.energy, vehicle },
    { text: description, media: prepared.value },
    locale,
  );
  return redirect({ href: `/request/${found.token}/describe`, locale });
}

/** F3 — l'automobiliste valide ou corrige les propositions (cases décochées = écartées). */
export async function confirmProposalsAction(formData: FormData): Promise<void> {
  const locale = await getLocale();
  const found = await requestFrom(formData);
  if (!found) return redirect({ href: "/", locale });
  const analysisId = Number(formData.get("analysisId"));
  const keys = formData.getAll("proposal").map(String);
  const saved = Number.isSafeInteger(analysisId) && (await confirmDescriptionAnalysis(found.request.id, analysisId, keys));
  return redirect({ href: { pathname: `/request/${found.token}/describe`, query: saved ? { confirmed: "1" } : {} }, locale });
}
