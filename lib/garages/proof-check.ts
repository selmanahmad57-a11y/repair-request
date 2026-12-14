/** F9 — contrôle du justificatif d'un garage : taille et type réel lu dans le contenu (signature). */
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // hardcode-ok: signature « %PDF- »
const JPEG = [0xff, 0xd8, 0xff]; // hardcode-ok: signature JPEG
const PNG = [0x89, 0x50, 0x4e, 0x47]; // hardcode-ok: signature PNG

const startsWith = (bytes: Uint8Array, signature: number[]) => signature.every((byte, index) => bytes[index] === byte);

export type ProofError = "required" | "tooLarge" | "unsupported";

export function checkProof(bytes: Uint8Array, maxBytes: number): { ok: true; kind: "pdf" | "image" } | { ok: false; error: ProofError } {
  if (bytes.byteLength === 0) return { ok: false, error: "required" };
  if (bytes.byteLength > maxBytes) return { ok: false, error: "tooLarge" };
  if (startsWith(bytes, PDF)) return { ok: true, kind: "pdf" };
  if (startsWith(bytes, JPEG) || startsWith(bytes, PNG)) return { ok: true, kind: "image" };
  return { ok: false, error: "unsupported" };
}

