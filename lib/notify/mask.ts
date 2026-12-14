/** « garage.dupont@exemple.fr » → « g***@exemple.fr » : jamais d'adresse en clair dans les journaux. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${email[0]}***${email.slice(at)}`;
}
