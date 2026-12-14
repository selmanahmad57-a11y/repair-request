"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

interface Props {
  max: number;
  maxDimension: number;
  /** Qualité JPEG de 1 à 100. */
  quality: number;
  onBusyChange: (busy: boolean) => void;
}

// hardcode-ok: la qualité de toBlob s'exprime entre 0 et 1 (paramètre en pourcentage)
const PERCENT = 100;

/**
 * Réduit une photo dans le navigateur (plus grand côté, JPEG) : envoi plus léger. Le canevas ne recopie aucune
 * métadonnée ; le serveur réencode de toute façon chaque photo sans métadonnées (lib/media/photo.ts).
 * Image illisible par le navigateur (HEIC sur certains navigateurs…) : fichier d'origine, contrôlé par le serveur.
 */
async function shrink(file: File, index: number, maxDimension: number, quality: number): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality / PERCENT));
    return blob ? new File([blob], `photo-${index + 1}.jpg`, { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/** F3 — jusqu'à `max` photos, avec la consigne de cadrage (pas de plaque, personne) et un aperçu. */
export function PhotoPicker({ max, maxDimension, quality, onBusyChange }: Props) {
  const t = useTranslations("Describe");
  const input = useRef<HTMLInputElement>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  const [tooMany, setTooMany] = useState(false);

  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  async function onChange() {
    const field = input.current;
    if (!field?.files) return;
    const files = [...field.files];
    setTooMany(files.length > max);
    if (files.length > max) {
      field.value = "";
      setPreviews([]);
      return;
    }
    onBusyChange(true);
    try {
      const small = await Promise.all(files.map((file, index) => shrink(file, index, maxDimension, quality)));
      const transfer = new DataTransfer();
      small.forEach((file) => transfer.items.add(file));
      field.files = transfer.files;
      setPreviews(small.map((file) => URL.createObjectURL(file)));
    } finally {
      onBusyChange(false);
    }
  }

  return (
    <div className="field">
      <label htmlFor="photos">{t("photos.label")}</label>
      <p id="photos-hint" className="field__hint">
        {t("photos.hint", { photos: max })}
      </p>
      <p id="photos-framing" className="notice" data-testid="photo-framing">
        {t("photos.framing")}
      </p>
      <input
        ref={input}
        id="photos"
        name="photos"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic"
        multiple
        onChange={onChange}
        aria-describedby={tooMany ? "photos-hint photos-framing photos-error" : "photos-hint photos-framing"}
        aria-invalid={tooMany || undefined}
        data-testid="photos-input"
      />
      {tooMany && (
        <p id="photos-error" className="field__error" role="alert" data-testid="photos-error">
          {t("errors.photosTooMany", { photos: max })}
        </p>
      )}
      {previews.length > 0 && (
        <ul className="media-previews" data-testid="photos-preview">
          {previews.map((url, index) => (
            <li key={url}>
              {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local (URL blob), sans optimisation possible */}
              <img src={url} alt={t("photos.preview", { n: index + 1 })} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
