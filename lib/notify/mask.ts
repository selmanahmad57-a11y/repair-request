/** « garage.dupont@exemple.fr » → « g***@exemple.fr » : jamais d'adresse en clair dans les journaux. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${email[0]}***${email.slice(at)}`;
}

// hardcode-ok: nombre de chiffres laissés visibles en fin de numéro (masquage, sans signification métier)
const PHONE_VISIBLE_DIGITS = 2;

/** « +33612345678 » → « +33*******78 » : indicatif et deux derniers chiffres seulement. */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length <= PHONE_VISIBLE_DIGITS + PHONE_VISIBLE_DIGITS) return "***";
  const prefix = phone.startsWith("+") ? `+${digits.slice(0, PHONE_VISIBLE_DIGITS)}` : "";
  const hidden = digits.length - PHONE_VISIBLE_DIGITS - (prefix ? PHONE_VISIBLE_DIGITS : 0);
  return `${prefix}${"*".repeat(hidden)}${digits.slice(-PHONE_VISIBLE_DIGITS)}`;
}

/** Numéro au format international E.164 : « + », puis de 8 à 15 chiffres, sans zéro en tête. */
export function isE164(phone: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(phone);
}
