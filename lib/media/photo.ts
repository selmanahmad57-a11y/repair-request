import sharp from "sharp";

export interface PhotoOptions {
  /** Plus grand côté, en pixels (paramètre media.photo_max_dimension). */
  maxDimension: number;
  /** Qualité JPEG, de 1 à 100 (paramètre media.photo_jpeg_quality). */
  quality: number;
}

export interface CleanPhoto {
  data: Uint8Array;
  contentType: "image/jpeg";
  width: number;
  height: number;
}

/**
 * F3 — prépare une photo AVANT tout stockage et tout envoi à l'IA : l'image est décodée puis réencodée en JPEG, ce qui
 * supprime TOUTES les métadonnées (EXIF dont la position GPS, l'appareil et la date ; XMP ; IPTC ; profil ICC
 * converti en sRGB). L'orientation EXIF est appliquée aux pixels avant suppression ; l'image est réduite au plus grand
 * côté configuré ; la transparence est remplacée par du blanc.
 * Renvoie null si le fichier n'est pas une image décodable (fichier corrompu, HEIC non converti…).
 */
export async function cleanPhoto(input: Uint8Array, options: PhotoOptions): Promise<CleanPhoto | null> {
  try {
    const { data, info } = await sharp(input, { failOn: "error" })
      .rotate()
      .resize({ width: options.maxDimension, height: options.maxDimension, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: options.quality })
      .toBuffer({ resolveWithObject: true });
    return { data: new Uint8Array(data), contentType: "image/jpeg", width: info.width, height: info.height };
  } catch {
    return null;
  }
}
