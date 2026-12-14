import { checkMedia } from "@/lib/storage/media";

export interface MediaLimits {
  photosMax: number;
  photoMaxBytes: number;
  voiceMaxBytes: number;
}

export type UploadError = "photosTooMany" | "photoTooLarge" | "photoUnsupported" | "voiceTooLarge" | "voiceUnsupported";

export interface CheckedUploads {
  photos: Uint8Array[];
  voice: { data: Uint8Array; contentType: string } | null;
}

/**
 * F3 — contrôle des fichiers reçus avec une description : nombre de photos, taille, type réel lu dans le contenu
 * (jamais le nom ni le type annoncé). Les champs de fichier vides (aucun fichier choisi) sont ignorés.
 */
export function checkUploads(
  input: { photos: Uint8Array[]; voice: Uint8Array | null },
  limits: MediaLimits,
): { ok: true; value: CheckedUploads } | { ok: false; error: UploadError } {
  const photos = input.photos.filter((photo) => photo.byteLength > 0);
  if (photos.length > limits.photosMax) return { ok: false, error: "photosTooMany" };
  for (const photo of photos) {
    const check = checkMedia(photo, "photo", limits.photoMaxBytes);
    if (!check.ok) return { ok: false, error: check.reason === "too_large" ? "photoTooLarge" : "photoUnsupported" };
  }
  let voice: CheckedUploads["voice"] = null;
  if (input.voice && input.voice.byteLength > 0) {
    const check = checkMedia(input.voice, "audio", limits.voiceMaxBytes);
    if (!check.ok) return { ok: false, error: check.reason === "too_large" ? "voiceTooLarge" : "voiceUnsupported" };
    voice = { data: input.voice, contentType: check.contentType };
  }
  return { ok: true, value: { photos, voice } };
}
