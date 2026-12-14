/**
 * Nombre de segments d'un SMS, donc de SMS facturés (norme GSM 03.38 / 3GPP TS 23.038) :
 * - alphabet GSM 7 bits : 160 caractères en un segment ; au-delà, 153 par segment (en-tête de concaténation).
 *   Les caractères d'extension ( ^ { } \ [ ] ~ | € ) comptent double et ne sont jamais coupés entre deux segments ;
 * - un seul caractère hors de cet alphabet (arabe, emoji, la plupart des accents hors é è ù ì ò à…) fait passer tout
 *   le message en UCS-2 : 70 caractères en un segment, 67 au-delà (un emoji compte pour deux).
 */
const GSM_BASIC =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXTENSION = "^{}\\[~]|€\f";

// hardcode-ok: limite de la norme GSM (un segment, alphabet 7 bits)
const GSM_SINGLE = 160;
// hardcode-ok: limite de la norme GSM (segment d'un message concaténé, alphabet 7 bits)
const GSM_MULTI = 153;
// hardcode-ok: limite de la norme GSM (un segment, UCS-2)
const UCS2_SINGLE = 70;
// hardcode-ok: limite de la norme GSM (segment d'un message concaténé, UCS-2)
const UCS2_MULTI = 67;

export type SmsEncoding = "gsm7" | "ucs2";

export interface SmsSegments {
  encoding: SmsEncoding;
  /** Unités utilisées : septets (GSM 7 bits) ou unités UTF-16 (UCS-2). */
  units: number;
  segments: number;
}

/** Remplit des segments de `capacity` unités sans couper un caractère (chaque caractère a son poids). */
function pack(weights: number[], capacity: number): number {
  let segments = 1;
  let used = 0;
  for (const weight of weights) {
    if (used + weight > capacity) {
      segments += 1;
      used = 0;
    }
    used += weight;
  }
  return segments;
}

export function countSmsSegments(text: string): SmsSegments {
  const chars = Array.from(text);
  const gsm = chars.every((c) => GSM_BASIC.includes(c) || GSM_EXTENSION.includes(c));
  const weights = gsm
    ? chars.map((c) => (GSM_EXTENSION.includes(c) ? 2 : 1)) // hardcode-ok: caractère d'extension GSM = 2 septets
    : chars.map((c) => c.length);
  const units = weights.reduce((sum, w) => sum + w, 0);
  const [single, multi]: [number, number] = gsm ? [GSM_SINGLE, GSM_MULTI] : [UCS2_SINGLE, UCS2_MULTI];
  const segments = units === 0 ? 0 : units <= single ? 1 : pack(weights, multi);
  return { encoding: gsm ? "gsm7" : "ucs2", units, segments };
}
