import type { MediaKind } from "./keys";

/**
 * Type réel d'un fichier, d'après ses premiers octets (jamais d'après le nom ni le type annoncé par le navigateur).
 * Signatures en hexadécimal ; « ?? » = octet quelconque.
 */
const SIGNATURES: { kind: MediaKind; contentType: string; hex: string }[] = [
  { kind: "photo", contentType: "image/jpeg", hex: "ffd8ff" },
  { kind: "photo", contentType: "image/png", hex: "89504e470d0a1a0a" },
  { kind: "photo", contentType: "image/webp", hex: "52494646????????57454250" }, // RIFF....WEBP
  { kind: "photo", contentType: "image/heic", hex: "????????6674797068656963" }, // ....ftypheic (iPhone)
  { kind: "photo", contentType: "image/heic", hex: "????????667479706d696631" }, // ....ftypmif1
  { kind: "audio", contentType: "audio/webm", hex: "1a45dfa3" }, // EBML (Chrome, Firefox, Android)
  { kind: "audio", contentType: "audio/ogg", hex: "4f676753" }, // OggS
  { kind: "audio", contentType: "audio/mp4", hex: "????????667479704d344120" }, // ....ftypM4A (Safari)
  { kind: "audio", contentType: "audio/mp4", hex: "????????6674797069736f6d" }, // ....ftypisom (Safari)
  { kind: "audio", contentType: "audio/mpeg", hex: "494433" }, // ID3
  { kind: "audio", contentType: "audio/wav", hex: "52494646????????57415645" }, // RIFF....WAVE
];

function matches(bytes: Uint8Array, hex: string): boolean {
  const pairs = hex.match(/.{2}/g) ?? [];
  if (bytes.length < pairs.length) return false;
  // hardcode-ok: base hexadécimale
  return pairs.every((pair, i) => pair === "??" || bytes[i] === parseInt(pair, 16));
}

export function detectMediaType(bytes: Uint8Array): { kind: MediaKind; contentType: string } | null {
  const found = SIGNATURES.find((signature) => matches(bytes, signature.hex));
  return found ? { kind: found.kind, contentType: found.contentType } : null;
}

export type MediaCheck = { ok: true; contentType: string } | { ok: false; reason: "unsupported" | "too_large" | "empty" };

/** Vérifie un fichier reçu : non vide, du type attendu (photo ou audio), sous la taille maximale (configuration). */
export function checkMedia(bytes: Uint8Array, expected: MediaKind, maxBytes: number): MediaCheck {
  if (bytes.byteLength === 0) return { ok: false, reason: "empty" };
  if (bytes.byteLength > maxBytes) return { ok: false, reason: "too_large" };
  const detected = detectMediaType(bytes);
  if (!detected || detected.kind !== expected) return { ok: false, reason: "unsupported" };
  return { ok: true, contentType: detected.contentType };
}
