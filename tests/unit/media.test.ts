import exifReader from "exif-reader";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { settingSchemas } from "@/lib/config/settings";
import { cleanPhoto } from "@/lib/media/photo";
import { SERVER_ACTION_BODY_LIMIT_BYTES } from "@/lib/media/transport";
import { checkUploads } from "@/lib/media/uploads";
import { readSeedData } from "@/scripts/seed/data";

const options = { maxDimension: 1600, quality: 80 };

/** Photo de téléphone simulée : EXIF avec position GPS, marque, modèle, date, et orientation « tournée de 90° ». */
async function phonePhoto(width = 40, height = 20) {
  return new Uint8Array(
    await sharp({ create: { width, height, channels: 3, background: "#c00000" } })
      .jpeg()
      .withExif({
        IFD0: { Make: "Testphone", Model: "Modèle X", DateTime: "2026:12:14 09:30:00" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "47/1 28/1 12/1", GPSLongitudeRef: "W", GPSLongitude: "0/1 33/1 6/1" },
      })
      .withMetadata({ orientation: 6 })
      .toBuffer(),
  );
}

const latin1 = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");

describe("F3 — photos : métadonnées supprimées avant tout stockage", () => {
  it("la photo d'origine contient bien une position GPS (contrôle du test)", async () => {
    const original = await phonePhoto();
    const exif = exifReader((await sharp(original).metadata()).exif!);
    expect(exif.GPSInfo).toMatchObject({ GPSLatitudeRef: "N", GPSLatitude: [47, 28, 12] });
    expect(latin1(original)).toContain("Testphone");
  });

  it("EXIF (dont GPS), XMP, IPTC et profil ICC supprimés ; orientation appliquée aux pixels", async () => {
    const clean = await cleanPhoto(await phonePhoto(), options);
    expect(clean).not.toBeNull();
    const metadata = await sharp(clean!.data).metadata();
    expect(metadata.format).toBe("jpeg");
    expect(metadata.exif).toBeUndefined();
    expect(metadata.xmp).toBeUndefined();
    expect(metadata.iptc).toBeUndefined();
    expect(metadata.icc).toBeUndefined();
    expect(metadata.orientation).toBeUndefined();
    // Aucun segment APP1 « Exif » ni trace des valeurs d'origine dans les octets.
    expect(latin1(clean!.data)).not.toMatch(/Exif|Testphone|GPS|2026:12:14/);
    // 40 × 20 tournée de 90° → 20 × 40.
    expect(clean).toMatchObject({ contentType: "image/jpeg", width: 20, height: 40 });
    expect([metadata.width, metadata.height]).toEqual([20, 40]);
  });

  it("réduit au plus grand côté configuré, sans agrandir ; PNG transparent → JPEG sur fond blanc", async () => {
    const large = new Uint8Array(await sharp({ create: { width: 4000, height: 1000, channels: 3, background: "#123456" } }).png().toBuffer());
    expect(await cleanPhoto(large, options)).toMatchObject({ width: 1600, height: 400 });
    const transparent = new Uint8Array(
      await sharp({ create: { width: 10, height: 10, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer(),
    );
    const clean = await cleanPhoto(transparent, options);
    expect(clean).toMatchObject({ contentType: "image/jpeg", width: 10, height: 10 });
    const { data } = await sharp(clean!.data).raw().toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(250);
  });

  it("fichier illisible (corrompu, HEIC non converti) → refusé", async () => {
    const heic = new Uint8Array([0, 0, 0, 24, ...Buffer.from("ftypheic"), 0, 0, 0, 0]);
    expect(await cleanPhoto(heic, options)).toBeNull();
    const truncated = (await phonePhoto()).slice(0, 60);
    expect(await cleanPhoto(truncated, options)).toBeNull();
  });
});

describe("F3 — contrôle des fichiers reçus", () => {
  const limits = { photosMax: 3, photoMaxBytes: 1000, voiceMaxBytes: 500 };
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2]);

  it("accepte jusqu'au nombre maximal de photos et un message vocal ; ignore les champs vides", () => {
    expect(checkUploads({ photos: [jpeg, jpeg, jpeg, new Uint8Array()], voice: webm }, limits)).toEqual({
      ok: true,
      value: { photos: [jpeg, jpeg, jpeg], voice: { data: webm, contentType: "audio/webm" } },
    });
    expect(checkUploads({ photos: [], voice: new Uint8Array() }, limits)).toEqual({ ok: true, value: { photos: [], voice: null } });
  });

  it("refuse : trop de photos, photo trop lourde, type réel inattendu, message vocal trop lourd ou non audio", () => {
    expect(checkUploads({ photos: [jpeg, jpeg, jpeg, jpeg], voice: null }, limits)).toEqual({ ok: false, error: "photosTooMany" });
    expect(checkUploads({ photos: [new Uint8Array([0xff, 0xd8, 0xff, ...new Uint8Array(1000)])], voice: null }, limits)).toEqual({
      ok: false,
      error: "photoTooLarge",
    });
    expect(checkUploads({ photos: [webm], voice: null }, limits)).toEqual({ ok: false, error: "photoUnsupported" });
    expect(checkUploads({ photos: [], voice: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new Uint8Array(500)]) }, limits)).toEqual({
      ok: false,
      error: "voiceTooLarge",
    });
    expect(checkUploads({ photos: [], voice: jpeg }, limits)).toEqual({ ok: false, error: "voiceUnsupported" });
  });

  it("les limites du seed (photos + message vocal + texte) tiennent dans la taille maximale d'une action serveur", () => {
    const settings = new Map(readSeedData().settings.map((s) => [s.key, s.value]));
    const value = <K extends keyof typeof settingSchemas>(key: K) => settingSchemas[key].parse(settings.get(key)) as number;
    const text = value("ai.description_max_length") * 4; // UTF-8 : 4 octets par caractère au plus
    const total = value("media.photos_max") * value("media.photo_max_bytes") + value("media.voice_max_bytes") + text;
    expect(total).toBeLessThan(SERVER_ACTION_BODY_LIMIT_BYTES);
  });
});
