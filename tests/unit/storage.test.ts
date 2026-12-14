import { describe, expect, it } from "vitest";
import { createMemoryStorage } from "@/lib/storage/adapters/memory";
import { checkMedia, detectMediaType, mediaKey, requestPrefix } from "@/lib/storage";

const REQUEST = "3f2a1c4e-8b7d-4e21-9a6b-0c5d2e7f1a90";
const FILE = "9b1d7e2a-4c3f-4a8e-b2d1-6e5f0a7c3b12";
const hex = (value: string) => Uint8Array.from(value.match(/.{2}/g)!.map((pair) => parseInt(pair, 16)));
const ascii = (value: string) => new TextEncoder().encode(value);

describe("stockage — clés", () => {
  it("clé sans donnée personnelle, rangée sous la demande", () => {
    expect(mediaKey(REQUEST, "photo", FILE)).toBe(`requests/${REQUEST}/photo/${FILE}`);
    expect(mediaKey(REQUEST, "audio").startsWith(requestPrefix(REQUEST))).toBe(true);
  });
  it("refuse un identifiant qui n'est pas un UUID (pas de nom de fichier, pas de « ../ »)", () => {
    expect(() => mediaKey("../autre", "photo")).toThrow();
    expect(() => mediaKey(REQUEST, "photo", "photo-de-jean.jpg")).toThrow();
  });
});

describe("stockage — type réel des fichiers", () => {
  it("reconnaît les photos et les messages vocaux courants", () => {
    expect(detectMediaType(hex("ffd8ffe000104a464946"))).toEqual({ kind: "photo", contentType: "image/jpeg" });
    expect(detectMediaType(hex("89504e470d0a1a0a0000"))).toEqual({ kind: "photo", contentType: "image/png" });
    expect(detectMediaType(ascii("RIFF\0\0\0\0WEBPVP8 "))).toEqual({ kind: "photo", contentType: "image/webp" });
    expect(detectMediaType(ascii("\0\0\0\x18ftypheic"))).toEqual({ kind: "photo", contentType: "image/heic" });
    expect(detectMediaType(hex("1a45dfa3a3428286"))).toEqual({ kind: "audio", contentType: "audio/webm" });
    expect(detectMediaType(ascii("OggS\0\x02"))).toEqual({ kind: "audio", contentType: "audio/ogg" });
    expect(detectMediaType(ascii("\0\0\0\x1cftypM4A "))).toEqual({ kind: "audio", contentType: "audio/mp4" });
    expect(detectMediaType(ascii("RIFF\0\0\0\0WAVEfmt "))).toEqual({ kind: "audio", contentType: "audio/wav" });
  });
  it("refuse un fichier inconnu, vide, trop gros ou du mauvais genre", () => {
    expect(detectMediaType(ascii("<svg xmlns="))).toBeNull();
    expect(checkMedia(new Uint8Array(), "photo", 10)).toEqual({ ok: false, reason: "empty" });
    expect(checkMedia(hex("ffd8ffe000104a464946"), "photo", 4)).toEqual({ ok: false, reason: "too_large" });
    expect(checkMedia(hex("1a45dfa3a3428286"), "photo", 100)).toEqual({ ok: false, reason: "unsupported" });
    expect(checkMedia(hex("ffd8ffe000104a464946"), "photo", 100)).toEqual({ ok: true, contentType: "image/jpeg" });
  });
});

describe("stockage — adaptateur factice en mémoire", () => {
  it("écrit, relit, donne un lien temporaire et supprime", async () => {
    const storage = createMemoryStorage({ now: () => 1_700_000_000_000 });
    const key = mediaKey(REQUEST, "photo", FILE);
    const body = hex("ffd8ffe0");
    await storage.put(key, body, "image/jpeg");
    body[0] = 0; // une modification après l'écriture ne touche pas l'objet stocké
    expect(await storage.get(key)).toEqual({ body: hex("ffd8ffe0"), contentType: "image/jpeg" });
    expect(await storage.signedUrl(key, { expiresInSeconds: 300 })).toBe(`memory://${key}?expires=1700000300`);
    await storage.delete(key);
    await storage.delete(key); // idempotent
    expect(await storage.get(key)).toBeNull();
    await expect(storage.signedUrl(key, { expiresInSeconds: 300 })).rejects.toThrow();
  });
});
