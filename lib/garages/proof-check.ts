/**
 * F9 — contrôle du justificatif d'un garage : taille et type réel lu dans le contenu, jamais dans le nom du fichier
 * ni dans le type annoncé par le navigateur (le nom d'origine n'est d'ailleurs pas conservé).
 * - PDF : signature « %PDF- » au début et marqueur de fin « %%EOF » dans les derniers octets (fichier complet) ;
 *   conservé tel quel, puis servi seulement à un administrateur, dans un bac à sable.
 * - JPEG, PNG : signature au début ; l'image est ensuite décodée et réencodée (lib/media/photo.ts) : un fichier qui
 *   n'est pas réellement une image est refusé à cette étape.
 */
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // hardcode-ok: signature « %PDF- »
const PDF_END = "%%EOF";
// hardcode-ok: fenêtre de recherche du marqueur de fin d'un PDF (octets), selon la spécification PDF
const PDF_END_WINDOW = 1024;
const JPEG = [0xff, 0xd8, 0xff]; // hardcode-ok: signature JPEG
const PNG = [0x89, 0x50, 0x4e, 0x47]; // hardcode-ok: signature PNG

const startsWith = (bytes: Uint8Array, signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
const pdfComplete = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes.subarray(-PDF_END_WINDOW)).includes(PDF_END);

export type ProofError = "required" | "tooLarge" | "unsupported";

export function checkProof(bytes: Uint8Array, maxBytes: number): { ok: true; kind: "pdf" | "image" } | { ok: false; error: ProofError } {
  if (bytes.byteLength === 0) return { ok: false, error: "required" };
  if (bytes.byteLength > maxBytes) return { ok: false, error: "tooLarge" };
  if (startsWith(bytes, PDF)) return pdfComplete(bytes) ? { ok: true, kind: "pdf" } : { ok: false, error: "unsupported" };
  if (startsWith(bytes, JPEG) || startsWith(bytes, PNG)) return { ok: true, kind: "image" };
  return { ok: false, error: "unsupported" };
}
