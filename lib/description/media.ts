import { getConfig } from "@/lib/config";
import { cleanPhoto, type CleanPhoto } from "@/lib/media/photo";
import { checkUploads, type UploadError } from "@/lib/media/uploads";

export interface PreparedMedia {
  /** Photos réencodées, sans métadonnées (EXIF, GPS) : seule version stockée et envoyée à l'IA. */
  photos: CleanPhoto[];
  voice: { data: Uint8Array; contentType: string } | null;
}

/** Limites lues dans la configuration, aussi transmises au formulaire (contrôles et réduction dans le navigateur). */
export async function mediaLimits() {
  const config = getConfig();
  const [photosMax, photoMaxBytes, photoMaxDimension, photoQuality, voiceMaxSeconds, voiceMaxBytes] = await Promise.all([
    config.getSetting("media.photos_max"),
    config.getSetting("media.photo_max_bytes"),
    config.getSetting("media.photo_max_dimension"),
    config.getSetting("media.photo_jpeg_quality"),
    config.getSetting("media.voice_max_seconds"),
    config.getSetting("media.voice_max_bytes"),
  ]);
  return { photosMax, photoMaxBytes, photoMaxDimension, photoQuality, voiceMaxSeconds, voiceMaxBytes };
}

export type MediaLimitSettings = Awaited<ReturnType<typeof mediaLimits>>;

/** F3 — contrôle des fichiers reçus, puis nettoyage des photos AVANT tout stockage et tout envoi à l'IA. */
export async function prepareMedia(
  input: { photos: Uint8Array[]; voice: Uint8Array | null },
  limits: MediaLimitSettings,
): Promise<{ ok: true; value: PreparedMedia } | { ok: false; error: UploadError }> {
  const checked = checkUploads(input, limits);
  if (!checked.ok) return checked;
  const photos: CleanPhoto[] = [];
  for (const photo of checked.value.photos) {
    const clean = await cleanPhoto(photo, { maxDimension: limits.photoMaxDimension, quality: limits.photoQuality });
    if (!clean) return { ok: false, error: "photoUnsupported" };
    photos.push(clean);
  }
  return { ok: true, value: { photos, voice: checked.value.voice } };
}
